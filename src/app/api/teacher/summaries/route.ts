import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { fetchAsInlineFile, generateSummary } from "@/lib/gemini";
import { groundQuotes } from "@/lib/summary-ground";
import { firstZodError, generateSummarySchema } from "@/lib/validation";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";
import { styleGuideForText } from "@/lib/external-books";
import { consumePlanQuota } from "@/lib/plan-usage";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { TEACHER_PLAN_LABELS } from "@/lib/plan-limits";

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
 * لا يُبنى بلا مصدر: نص يلصقه، أو ملف موجود أصلًا على المنصة (نموذج إجابة
 * واجب، أو ملف رفعه لمولّد الامتحانات). ملخص «دقيق» بلا مادة تحته هو نفس
 * المقال العام اللي المفروض نتجنبه، فبنرفض بدل ما نسلّمه.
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

  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى. الحساب شغال للقراءة بس، وكلّمنا على واتساب للتجديد." }, { status: 403 });
  }
  const parsed = generateSummarySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const { topic, subject, source_text, source_file_path } = parsed.data;

  if (!source_text?.trim() && !source_file_path) {
    return Response.json(
      {
        error:
          "الملخص المتقدم بيتبني على المادة نفسها. الزق نص الموضوع، أو اختار ملفًا من ملفاتك على المنصة.",
      },
      { status: 400 }
    );
  }

  // حدود ملخصات الباقة من plan-limits، بعد التحقق من المصدر.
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

  const admin = createAdminClient();
  const { data: teacher } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", auth.teacherId)
    .maybeSingle<{ subject: string | null }>();

  const finalSubject = subject?.trim() || teacher?.subject?.trim() || "عام";

  let sourceFile = null;
  let sourceLabel = "نص لصقته";
  let sourceKind: "file" | "text" = "text";

  if (!source_text?.trim()) {
    const normalized = (source_file_path ?? "").replace(/^\/+/, "");
    if (!normalized.startsWith(`${auth.teacherId}/`) || normalized.includes("..")) {
      return Response.json({ error: "مسار الملف مش مظبوط. ارفع الملف تاني." }, { status: 400 });
    }

    const { data: signed, error: signedError } = await admin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(normalized, SIGNED_URL_TTL_SECONDS);

    if (signedError || !signed?.signedUrl) {
      return Response.json({ error: "مش قادرين نوصل للملف. ارفعه تاني." }, { status: 404 });
    }

    try {
      sourceFile = await fetchAsInlineFile(signed.signedUrl);
    } catch {
      return Response.json({ error: "مقدرناش نحمّل الملف. جرّب تاني." }, { status: 502 });
    }

    sourceKind = "file";
    sourceLabel = baseName(normalized);
  }

  try {
    // مرجع الأسلوب: الصف من نص الورقة لو مكتوب فيها، وإلا مفيش مرجع.
    const styleGuide = await styleGuideForText(admin, {
      subjectName: finalSubject,
      text: source_text ?? "",
      query: (source_text ?? "").slice(0, 800) || finalSubject,
    });
    const generated = await generateSummary({
      kind: "advanced",
      sourceKind,
      subject: finalSubject,
      topic,
      sourceText: source_text?.trim() || null,
      sourceFile,
      styleGuide: styleGuide.prompt || null,
    });

    // الاقتباس بيتعرض فقط لو اتأكد من نص. مع ملف مفيش نص عندنا، فمفيش اقتباسات.
    const grounded = groundQuotes(generated, source_text?.trim() || null);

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
          (source_text ?? "").split(/\s+/).filter(Boolean).length < SHORT_SOURCE_WORDS,
        style_sources: styleGuide.sources.length > 0 ? styleGuide.sources : null,
      })
      .select("id")
      .single<{ id: string }>();

    if (insertError || !row) throw new Error("insert");

    return Response.json({ ok: true, id: row.id }, { status: 201 });
  } catch (error) {
    await quota.refund();
    logAiError("teacher-summaries", error);
    return Response.json(
      { error: "مقدرناش نعمل الملخص. جرّب تاني.", code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
