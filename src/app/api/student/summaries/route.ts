import { firstZodError } from "@/lib/validation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { consumePlanQuota } from "@/lib/plan-usage";
import { studentPlanFor } from "@/lib/student-plan";
import { generateSummary, SummaryRejectedError } from "@/lib/gemini";
import { groundQuotes } from "@/lib/summary-ground";
import { containsStyleGuideOverlap, styleGuideForStudent } from "@/lib/external-books";
import { STUDENT_SUMMARY_KINDS } from "@/lib/summary-kinds";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";
import {
  assertSubjectAllowed,
  subjectGuardResponse,
} from "@/lib/student-personalization";
import {
  canonicalCurriculumSubject,
  summarySourceLabel,
  type SummarySourceKind,
} from "@/lib/summary-source-core";
import { bankGroundingForSummary } from "@/lib/summary-bank-ground";
import { SUMMARY_REJECTED_MESSAGE } from "@/lib/summary-repair-core";
import { questionLanguageFor } from "@/lib/question-language-core";

export const runtime = "nodejs";
export const maxDuration = 120;

/** أقل من كده يعتبر مصدرًا قصيرًا، والصفحة تقول للطالب إن الملخص على قدر الملف. */
const SHORT_SOURCE_WORDS = 400;

const bodySchema = z.object({
  subject: z.string().trim().min(2, "اكتب المادة.").max(100, "اسم المادة طويل."),
  topic: z.string().trim().max(200, "الموضوع طويل.").optional(),
  kind: z.enum(STUDENT_SUMMARY_KINDS, { error: "اختار نوع الملخص." }),
  /** لو موجود، الملخص من نص الملف ده فقط، والاقتباسات تُتحقق منه. اختياري. */
  material_id: z.string().uuid("الملف مش مظبوط.").optional(),
  /** نص يلصقه الطالب — اختياري، والاقتباسات تُتحقق منه. */
  source_text: z.string().trim().max(20000, "النص طويل.").optional(),
});

const LANGUAGE_NAMES: Record<string, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
  de: "Deutsch",
};

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * ملخص الطالب: اسم الموضوع وحده كافٍ لتوليد فوري، ورفع ملف أو لصق نص
 * اختياري لا إلزامي. المادة من مواد منهجه فقط خادميًا (غيرها 403)،
 * وبلا مصدر من الطالب التوليد بيتأرّض بمادة موثّقة من بنك الأسئلة عن
 * الموضوع — من نطاق صفه ولغته — قدر الإمكان، والوسم صريح في كل
 * الحالات: موضوع فقط/نص/ملف/بنك، ومفيش اقتباس بلا نص يتحقق منه.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  // المجانية دائمة بحدودها: لا قفل بعد 7 أيام، والحدود تحت هي الحارس.

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني.") }, { status: 400 });
  }
  const input = parsed.data;
  const pastedText = input.source_text?.trim() || null;

  if (input.material_id && pastedText) {
    return Response.json(
      { error: "اختار مصدرًا واحدًا: ملف من ملفاتك أو نص تلصقه، أو سيب الاتنين واكتب الموضوع بس." },
      { status: 400 }
    );
  }

  // حارس المنهج خادميًا قبل الحصة والتوليد: مادة برّه مواد صفه وشعبته
  // ترجع 403 مهما اتبعتت من واجهة معدّلة، والاسم المرجعي من منهجه هو
  // اللي بيتحفظ ويتأرّض بيه البنك.
  const guard = await assertSubjectAllowed(student.userId, input.subject);
  if (!guard.allowed) return subjectGuardResponse(guard);
  const subject =
    canonicalCurriculumSubject(guard.personalization.subjects, input.subject) ??
    input.subject;

  const admin = createAdminClient();

  let sourceText: string | null = pastedText;
  let sourceLabel = pastedText
    ? summarySourceLabel("text")
    : summarySourceLabel("topic");
  let sourceKind: SummarySourceKind = pastedText ? "text" : "topic";
  let truncated = false;
  let sourceShort = pastedText
    ? pastedText.split(/\s+/).filter(Boolean).length < SHORT_SOURCE_WORDS
    : false;

  if (input.material_id) {
    const { data: material } = await admin
      .from("student_materials")
      .select("id, file_name, page_count, extracted_text, text_truncated, text_state")
      .eq("id", input.material_id)
      .eq("user_id", student.userId)
      .maybeSingle();

    if (!material) return Response.json({ error: "الملف ده مش موجود." }, { status: 404 });
    if (material.text_state !== "ok" || !material.extracted_text) {
      return Response.json(
        {
          // «scanned» حكم الموديل على الملف إنه مش مقروء - ده عيب الملف فعلًا.
          // «failed» عطل عندنا وقت المعالجة، والرسالة اللي بتتهم الملف بتخلي
          // الطالب يعيد الرفع وهو مش غلطان.
          error:
            material.text_state === "scanned"
              ? "الملف ده مش مقروء، فمفيش ملخص منه. ارفع نسخة أوضح."
              : "الملف اترفع بس معالجته وقفت. جرّب تاني بعد شوية.",
        },
        { status: 422 }
      );
    }

    sourceText = String(material.extracted_text);
    sourceLabel = String(material.file_name);
    sourceKind = "material";
    truncated = Boolean(material.text_truncated);
    sourceShort = sourceText.split(/\s+/).filter(Boolean).length < SHORT_SOURCE_WORDS;
  }

  const topic = input.topic?.trim() || null;
  if (!sourceText && !topic) {
    return Response.json({ error: "اكتب الدرس أو الموضوع، أو اختار ملفًا من ملفاتك، أو الزق نصًا." }, { status: 400 });
  }

  // حدود الباقة بعد التحقق: محاولة ناقصة أو مادة برّه المنهج أو ملف
  // غير مقروء ما تاخدش من رصيد الطالب. المسارات بتشارك نفس العدّاد
  // فالحد ما يتضاعفش، وسقف الـAI العام شغال على التوليد نفسه.
  const plan = await studentPlanFor(student.userId);
  const quota = await consumePlanQuota({
    service: "student-summary",
    subjectId: student.userId,
    perDay: plan.limits.summariesPerDay,
    perMonth: plan.limits.summariesPerMonth,
    label: "الملخصات",
    planLabel: plan.label,
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  try {
    // موضوع فقط: تأريض بمادة بنك موثّقة عن الموضوع من منهج الطالب
    // نفسه قدر الإمكان، والوسم بيقول الحقيقة في الحالتين.
    let bankText: string | null = null;
    if (sourceKind === "topic" && topic) {
      const grounding = await bankGroundingForSummary(admin, {
        subject,
        topic,
        gradeScope: guard.personalization.gradeScope,
        language: questionLanguageFor(subject, student.studyLanguage),
      });
      if (grounding) {
        sourceKind = "bank";
        bankText = grounding.text;
        sourceLabel = `${summarySourceLabel("bank")} — ${grounding.used} سؤال موثّق عن «${topic}»`;
      }
    }

    const styleGuide = await styleGuideForStudent(admin, {
      userId: student.userId,
      subjectName: subject,
      query: topic || (sourceText ? sourceText.slice(0, 800) : subject),
    });
    const generated = await generateSummary({
      kind: input.kind,
      sourceKind:
        sourceKind === "material"
          ? "file"
          : sourceKind === "topic"
            ? "none"
            : sourceKind,
      subject,
      topic,
      sourceText: bankText ?? sourceText,
      truncated,
      languageName: LANGUAGE_NAMES[student.studyLanguage] ?? "العربية",
      age: student.age,
      styleGuide: styleGuide.prompt || null,
    });

    // الاقتباس من نص وفّره الطالب بس (ملف أو نص ملصوق) ومتحقق منه؛
    // بنك أو موضوع فقط: أي اقتباس يرجع بيتمسح قبل الحفظ والعرض.
    const grounded = groundQuotes(
      generated,
      sourceKind === "material" || sourceKind === "text" ? sourceText : null
    );
    if (containsStyleGuideOverlap(JSON.stringify(grounded.content), styleGuide.passages)) {
      throw new SummaryRejectedError("style-guide overlap");
    }

    const { data: row, error: insertError } = await admin
      .from("student_summaries")
      .insert({
        user_id: student.userId,
        subject,
        topic,
        kind: input.kind,
        source_kind: sourceKind,
        source_material_id: input.material_id ?? null,
        source_label: sourceLabel,
        content: grounded.content as unknown as Record<string, unknown>,
        verified_quotes: grounded.verified,
        dropped_quotes: grounded.dropped,
        source_short: sourceShort,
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
    logAiError("student-summary", error);

    // فشل التوليد ما ياخدش من رصيد الطالب. موضوع فقط/بنك رجع
    // ناقص حتى بعد إعادة الإصلاح الواحدة: ده عيب توليد عندنا،
    // فالحصة بترجع والرسالة بتقول كده صراحة. الاستثناء الباقي:
    // ملخص من ملف/نص وفّره الطالب واترفض — ردّ الرصيد كان هيخلي
    // المحاولة على نفس المصدر الناقص تتكرر ببلاش لحد ما تعدّي.
    const topicOnlyRejected =
      error instanceof SummaryRejectedError &&
      (sourceKind === "topic" || sourceKind === "bank");
    if (!(error instanceof SummaryRejectedError) || topicOnlyRejected) {
      await quota.refund();
      console.warn("summary generation failed, allowance refunded");
    } else {
      console.warn("summary rejected by quality check, allowance kept.");
    }

    return Response.json(
      {
        error: topicOnlyRejected
          ? SUMMARY_REJECTED_MESSAGE
          : "مقدرناش نعمل الملخص. جرّب تاني.",
        code: aiErrorCode(error),
      },
      { status: 502 }
    );
  }
}
