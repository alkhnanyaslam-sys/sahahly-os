import { createAdminClient } from "@/lib/supabase/server";
import { consumePlanQuota } from "@/lib/plan-usage";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { TEACHER_PLAN_LABELS } from "@/lib/plan-limits";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { fetchAsInlineFile, regenerateQuestion } from "@/lib/gemini";
import { firstZodError, repairExamQuestionSchema } from "@/lib/validation";
import { aiErrorCode, aiErrorMessage, logAiError } from "@/lib/ai-errors";
import { AI_EXAM_GENERATOR } from "@/lib/feature-status";

export const runtime = "nodejs";
export const maxDuration = 60;

const SOURCE_BUCKET = "mark-schemes";
const SIGNED_URL_TTL_SECONDS = 60 * 5;

/**
 * إعادة توليد سؤال واحد من نموذج امتحاني بعد ما الفحص الحسابي لقى تناقض بين
 * خطوات الحل والإجابة. الطلب منفصل عن طلب التوليد الأساسي عشان كل طلب يفضل
 * قصير، والعميل هو اللي بيعيد المحاولة ويوقف بعد مرتين.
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

  const parsed = repairExamQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { source_text, source_file_path, label, problem, question } = parsed.data;

  const plan = await teacherPlanFor(auth.teacherId);
  const quota = await consumePlanQuota({
    service: "exam-repair",
    subjectId: auth.teacherId,
    perMonth: plan.limits.questionRepairsPerMonth,
    label: "إصلاح أسئلة الامتحان",
    planLabel: TEACHER_PLAN_LABELS[plan.plan],
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  const admin = createAdminClient();
  let sourceFile = null;

  if (source_file_path) {
    const normalized = source_file_path.replace(/^\/+/, "");

    if (!normalized.startsWith(`${auth.teacherId}/`) || normalized.includes("..")) {
      return Response.json({ error: "مسار الملف مش مظبوط. ارفع الملف تاني." }, { status: 400 });
    }

    const { data: signed, error: signedError } = await admin.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(normalized, SIGNED_URL_TTL_SECONDS);

    if (signedError || !signed?.signedUrl) {
      return Response.json({ error: "مش قادرين نوصل لملف الامتحان. ارفعه تاني." }, { status: 404 });
    }

    try {
      sourceFile = await fetchAsInlineFile(signed.signedUrl);
    } catch {
      return Response.json({ error: "مقدرناش نحمّل ملف الامتحان. ارفعه تاني." }, { status: 502 });
    }
  }

  const { data: teacher } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", auth.teacherId)
    .maybeSingle<{ subject: string }>();

  try {
    const repaired = await regenerateQuestion({
      sourceText: source_text,
      sourceFile,
      subject: teacher?.subject,
      label,
      question,
      problem: problem ?? "",
    });

    if (!repaired) {
      return Response.json({ error: "مقدرناش نصلّح السؤال. جرّب تاني." }, { status: 502 });
    }

    return Response.json({ ok: true, question: repaired }, { status: 200 });
  } catch (error) {
    await quota.refund();
    logAiError("repair-exam-question", error);
    return Response.json(
      {
        error: aiErrorMessage(error, "مقدرناش نصلّح السؤال. جرّب تاني."),
        code: aiErrorCode(error),
      },
      { status: 502 }
    );
  }
}
