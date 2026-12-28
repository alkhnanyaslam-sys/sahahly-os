import { createAdminClient } from "@/lib/supabase/server";
import { consumePlanQuota } from "@/lib/plan-usage";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { TEACHER_PLAN_LABELS } from "@/lib/plan-limits";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { fetchAsInlineFile, generateParallelExams } from "@/lib/gemini";
import { firstZodError, generateExamSchema } from "@/lib/validation";
import { aiErrorCode, aiErrorMessage, logAiError } from "@/lib/ai-errors";
import { styleGuideForText } from "@/lib/external-books";
import { AI_EXAM_GENERATOR } from "@/lib/feature-status";

export const runtime = "nodejs";
export const maxDuration = 300;

const SOURCE_BUCKET = "mark-schemes";
const SIGNED_URL_TTL_SECONDS = 60 * 5;

/**
 * توليد نماذج امتحانية موازية (أ، ب، ج) من نص أو صورة امتحان:
 * 1) التحقق من الصلاحية (exam_generator.use).
 * 2) إن أُرسل ملف فيجب أن يكون داخل مجلد المدرس {teacher_id}/ في حاوية mark-schemes،
 *    فلا يستطيع مدرس قراءة ملفات مدرس آخر.
 * 3) إرسال المحتوى إلى Gemini واسترجاع النماذج مع إجاباتها بصيغة منظمة.
 */
export async function POST(request: Request) {
  // مقفول بقرار صاحب المنصة: المولّد تحت الصيانة لحد ما يتظبّط موديل أحسن.
  // الرد هنا قبل أي تحقق أو استهلاك رصيد، فمفيش طلب بيوصل للموديل.
  if (!AI_EXAM_GENERATOR.enabled) {
    return Response.json(
      { error: AI_EXAM_GENERATOR.message, maintenance: true },
      { status: 503 },
    );
  }

  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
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

  const parsed = generateExamSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { source_text, source_file_path, models_count } = parsed.data;

  if (!source_text?.trim() && !source_file_path) {
    return Response.json(
      { error: "أدخل نص الامتحان أو ارفع صورته." },
      { status: 400 }
    );
  }

  const plan = await teacherPlanFor(auth.teacherId);
  const quota = await consumePlanQuota({
    service: "exam-generate",
    subjectId: auth.teacherId,
    perMonth: plan.limits.examGenerationsPerMonth,
    label: "توليد الامتحانات",
    planLabel: TEACHER_PLAN_LABELS[plan.plan],
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  const admin = createAdminClient();
  let sourceFile = null;

  if (source_file_path) {
    const normalized = source_file_path.replace(/^\/+/, "");

    if (
      !normalized.startsWith(`${auth.teacherId}/`) ||
      normalized.includes("..")
    ) {
      return Response.json({ error: "مسار الملف مش مظبوط. ارفع الملف تاني." }, { status: 400 });
    }

    const { data: signed, error: signedError } = await admin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(normalized, SIGNED_URL_TTL_SECONDS);

    if (signedError || !signed?.signedUrl) {
      return Response.json(
        { error: "مش قادرين نوصل لملف الامتحان. ارفعه تاني." },
        { status: 404 }
      );
    }

    try {
      sourceFile = await fetchAsInlineFile(signed.signedUrl);
    } catch {
      return Response.json(
        { error: "مقدرناش نحمّل ملف الامتحان. ارفعه تاني." },
        { status: 502 }
      );
    }
  }

  const { data: teacher } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", auth.teacherId)
    .maybeSingle<{ subject: string }>();

  // مرجع الأسلوب: الصف بيتحدد من نص الورقة نفسها. لو الورقة مش مسمّية صف،
  // مفيش مرجع — عشان ما نسحبش من صف تاني.
  const styleGuide = await styleGuideForText(admin, {
    subjectName: teacher?.subject ?? null,
    text: source_text ?? "",
    query: (source_text ?? "").slice(0, 800) || (teacher?.subject ?? ""),
  });

  try {
    const exams = await generateParallelExams({
      sourceText: source_text,
      sourceFile,
      subject: teacher?.subject,
      styleGuide: styleGuide.prompt || null,
      modelsCount: models_count,
    });

    return Response.json({ ok: true, exams }, { status: 200 });
  } catch (error) {
    await quota.refund();
    logAiError("generate-exam", error);
    return Response.json(
      {
        error: aiErrorMessage(error, "مقدرناش نطلّع النماذج. جرّب تاني."),
        code: aiErrorCode(error),
      },
      { status: 502 }
    );
  }
}
