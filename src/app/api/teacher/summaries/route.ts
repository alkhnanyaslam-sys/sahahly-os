import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { fetchAsInlineFile, generateSummary, SummaryRejectedError } from "@/lib/gemini";
import { groundQuotes } from "@/lib/summary-ground";
import { firstZodError, generateSummarySchema } from "@/lib/validation";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";
import { styleGuideForText } from "@/lib/external-books";
import { consumePlanQuota } from "@/lib/plan-usage";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { TEACHER_PLAN_LABELS } from "@/lib/plan-limits";
import {
  summarySourceLabel,
  teacherSubjectLock,
  teacherSummarySubjectMessage,
  teacherSummaryTextViolation,
  type SummarySourceKind,
} from "@/lib/summary-source-core";
import { bankGroundingForSummary } from "@/lib/summary-bank-ground";
import { SUMMARY_REJECTED_MESSAGE } from "@/lib/summary-repair-core";

export const runtime = "nodejs";
export const maxDuration = 120;

const SOURCE_BUCKET = "mark-schemes";
const SIGNED_URL_TTL_SECONDS = 60 * 5;
const SHORT_SOURCE_WORDS = 400;

function baseName(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/**
 * الملخص المتقدم للمدرس.
 *
 * اسم الموضوع وحده كافٍ لتوليد فوري: رفع ملف أو لصق نص اختياري لا
 * إلزامي. بلا مصدر من المدرس، التوليد بيتأرّض بمادة موثّقة من بنك
 * الأسئلة عن الموضوع قدر الإمكان ويتوسم «من بنك أسئلة نظملي»، ولو
 * البنك مفيهوش مادة كفاية يتوسم «موضوع فقط» بصراحة — الوسم في كل
 * الحالات صريح (موضوع فقط/نص/ملف/بنك) ومفيش اقتباس بلا نص يتحقق منه.
 *
 * المادة مقفولة على مادة المدرس المختارة واجهة وخادمًا: أي مادة تانية
 * في حقل المادة أو مذكورة صراحة في الموضوع/النص ترجع 403 برسالة
 * محترمة قبل ما تلمس حصة الباقة أو النموذج.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("summaries.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى. الحساب شغال للقراءة بس، وكلّمنا على واتساب للتجديد." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = generateSummarySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const { topic, subject, source_text, source_file_path } = parsed.data;
  const pastedText = source_text?.trim() || null;

  if (pastedText && source_file_path) {
    return Response.json(
      { error: "اختار مصدرًا واحدًا: نص تلصقه أو ملف، أو سيب الاتنين واكتب الموضوع بس." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: teacher } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", auth.teacherId)
    .maybeSingle<{ subject: string | null }>();

  // قفل المادة خادميًا قبل الحصة والتوليد: مادة غير مادته = 403.
  const lock = teacherSubjectLock(teacher?.subject, subject);
  if (!lock.allowed) {
    return Response.json(
      {
        error:
          lock.reason === "missing"
            ? "حدّد مادتك في حسابك الأول، عشان الملخصات تطلع في مادتك بس."
            : teacherSummarySubjectMessage(lock.subject, subject),
        code: lock.reason === "missing" ? "teacher_subject_missing" : "subject_locked",
      },
      { status: 403 }
    );
  }
  const finalSubject = lock.subject;

  // الموضوع/النص الحر ما يبقاش بابًا خلفيًا لمادة تانية رغم قفل الحقل.
  const textViolation =
    teacherSummaryTextViolation(finalSubject, topic) ??
    teacherSummaryTextViolation(finalSubject, pastedText);
  if (textViolation) {
    return Response.json(
      { error: textViolation, code: "subject_locked" },
      { status: 403 }
    );
  }

  // مسار الملف يتحقق قبل الحصة: محاولة بمسار غلط ما تاخدش من رصيده.
  let normalizedFilePath: string | null = null;
  if (!pastedText && source_file_path) {
    normalizedFilePath = source_file_path.replace(/^\/+/, "");
    if (!normalizedFilePath.startsWith(`${auth.teacherId}/`) || normalizedFilePath.includes("..")) {
      return Response.json({ error: "مسار الملف مش مظبوط. ارفع الملف تاني." }, { status: 400 });
    }
  }

  // حدود ملخصات الباقة من plan-limits، بعد التحقق من المادة والمصدر.
  const plan = await teacherPlanFor(auth.teacherId);
  const quota = await consumePlanQuota({
    service: "teacher-summary",
    subjectId: auth.teacherId,
    perDay: plan.limits.summariesPerDay,
    perMonth: plan.limits.summariesPerMonth,
    label: "الملخصات",
    planLabel: TEACHER_PLAN_LABELS[plan.plan],
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  try {
    let sourceFile = null;
    let sourceText: string | null = pastedText;
    let sourceKind: SummarySourceKind = pastedText ? "text" : "topic";
    let sourceLabel = pastedText
      ? summarySourceLabel("text")
      : summarySourceLabel("topic");

    if (normalizedFilePath) {
      const { data: signed, error: signedError } = await admin.storage
        .from(SOURCE_BUCKET)
        .createSignedUrl(normalizedFilePath, SIGNED_URL_TTL_SECONDS);

      if (signedError || !signed?.signedUrl) {
        await quota.refund();
        return Response.json({ error: "مش قادرين نوصل للملف. ارفعه تاني." }, { status: 404 });
      }

      try {
        sourceFile = await fetchAsInlineFile(signed.signedUrl);
      } catch {
        await quota.refund();
        return Response.json({ error: "مقدرناش نحمّل الملف. جرّب تاني." }, { status: 502 });
      }

      sourceKind = "file";
      sourceLabel = baseName(normalizedFilePath);
    } else if (!pastedText) {
      // موضوع فقط: تأريض بمادة بنك موثّقة عن الموضوع قدر الإمكان،
      // والوسم بيقول الحقيقة في الحالتين.
      const grounding = await bankGroundingForSummary(admin, {
        subject: finalSubject,
        topic,
      });
      if (grounding) {
        sourceKind = "bank";
        sourceText = grounding.text;
        sourceLabel = `${summarySourceLabel("bank")} — ${grounding.used} سؤال موثّق عن «${topic}»`;
      }
    }

    // مرجع الأسلوب: الصف من نص الورقة لو مكتوب فيها، وإلا الموضوع.
    const styleGuide = await styleGuideForText(admin, {
      subjectName: finalSubject,
      text: pastedText ?? "",
      query: (pastedText ?? "").slice(0, 800) || topic,
    });
    const generated = await generateSummary({
      kind: "advanced",
      sourceKind:
        sourceKind === "topic"
          ? "none"
          : sourceKind === "file"
            ? "file"
            : sourceKind === "bank"
              ? "bank"
              : "text",
      subject: finalSubject,
      topic,
      sourceText,
      sourceFile,
      styleGuide: styleGuide.prompt || null,
    });

    // الاقتباس بيتعرض فقط لو اتأكد من نص وفّره المدرس. ملف inline أو
    // بنك أو موضوع فقط: مفيش اقتباسات أصلًا، وأي اقتباس يرجع بيتمسح.
    const grounded = groundQuotes(generated, pastedText);

    const { data: row, error: insertError } = await admin
      .from("teacher_summaries")
      .insert({
        teacher_id: auth.teacherId,
        subject: finalSubject,
        topic,
        kind: "advanced",
        source_kind: sourceKind,
        source_label: sourceLabel,
        content: grounded.content as unknown as Record<string, unknown>,
        verified_quotes: grounded.verified,
        dropped_quotes: grounded.dropped,
        source_short:
          sourceKind === "text" &&
          (pastedText ?? "").split(/\s+/).filter(Boolean).length < SHORT_SOURCE_WORDS,
        style_sources: styleGuide.sources.length > 0 ? styleGuide.sources : null,
      })
      .select("id")
      .single<{ id: string }>();

    if (insertError || !row) throw new Error("insert");

    return Response.json(
      { ok: true, id: row.id, source_kind: sourceKind, source_label: sourceLabel },
      { status: 201 }
    );
  } catch (error) {
    // الحصة بترجع في كل فشل هنا، ومنه ملخص موضوع فقط رجع ناقص
    // حتى بعد إعادة الإصلاح الواحدة — والرسالة بتقول كده صراحة.
    await quota.refund();
    logAiError("teacher-summaries", error);
    return Response.json(
      {
        error:
          error instanceof SummaryRejectedError
            ? SUMMARY_REJECTED_MESSAGE
            : "مقدرناش نعمل الملخص. جرّب تاني.",
        code: aiErrorCode(error),
      },
      { status: 502 }
    );
  }
}
