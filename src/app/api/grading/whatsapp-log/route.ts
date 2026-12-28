import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { gradeDraft, normalizeWhatsAppNumber, renderTemplate } from "@/lib/whatsapp-link";
import { allowRequest } from "@/lib/rate-limit";
import { guardTeacherSubjectRequest } from "@/lib/teacher-subject-lock-server";

export const runtime = "nodejs";

const bodySchema = z.object({
  submission_id: uuidSchema,
  target: z.enum(["student", "parent"]),
});

/**
 * يسجّل إن المدرس فتح واتساب بنتيجة الورقة (خطوة الضغط اليدوي).
 *
 * مهم: الموقع ما بيبعتش أي رسالة. الدالة دي بتسجّل إن المدرس ضغط الزر وفتح
 * واتساب برسالة مكتوبة، عشان يبقى عنده سجل مين اتبعتله وإمتى. الوصول الفعلي
 * للرسالة على تليفونه هو اللي بيأكده، مش الموقع.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("grading.review");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  if (!(await allowRequest("grading-whatsapp-log", auth.teacherId, 3600, 120))) {
    return Response.json({ error: "عمليات كتير في وقت قصير. استنى شوية." }, { status: 429 });
  }
  const admin = createAdminClient();

  const { data: submission } = await admin
    .from("submissions")
    .select("id, assessment_id, student_id, status, final_score, ai_score")
    .eq("id", parsed.data.submission_id)
    .maybeSingle();

  if (!submission) {
    return Response.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404 });
  }

  const { data: assessment } = await admin
    .from("assessments")
    .select("id, teacher_id, title, total_marks")
    .eq("id", submission.assessment_id)
    .maybeSingle();

  if (!assessment || assessment.teacher_id !== auth.teacherId) {
    return Response.json({ error: "مفيش تسليم بالبيانات دي." }, { status: 404 });
  }

  // مفيش نتيجة لولي الأمر قبل اعتمادها — الدرجة قبل الاعتماد قابلة للتغيير.
  if (submission.status !== "approved" && submission.status !== "sent_to_parent") {
    return Response.json(
      { error: "اعتمد النتيجة الأول قبل ما تبعتها على واتساب." },
      { status: 409 }
    );
  }

  const { data: student } = await admin
    .from("students")
    .select("name, student_phone, parent_phone")
    .eq("id", submission.student_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  const { data: teacher } = await admin
    .from("teachers")
    .select("name")
    .eq("id", assessment.teacher_id)
    .maybeSingle();

  const score = submission.final_score ?? submission.ai_score;
  if (score === null || score === undefined) {
    return Response.json({ error: "مفيش درجة معتمدة للورقة دي لسه." }, { status: 409 });
  }
  const { data: waSettings } = await admin
    .from("teacher_whatsapp_settings")
    .select("message_templates")
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{ message_templates: Record<string, string> | null }>();
  const message = renderTemplate(
    waSettings?.message_templates?.result,
    {
      student: student?.name ?? "",
      assessment: assessment.title,
      score: String(Number(score)),
      total: String(Number(assessment.total_marks)),
    },
    gradeDraft({
      studentName: student?.name ?? "",
      assessmentTitle: assessment.title,
      scoreLabel: String(Number(score)),
      totalLabel: String(Number(assessment.total_marks)),
      teacherName: teacher?.name ?? null,
    })
  );

  const rawPhone =
    parsed.data.target === "student" ? student?.student_phone : student?.parent_phone;
  const phone = normalizeWhatsAppNumber(rawPhone ?? null);

  if (!phone) {
    return Response.json(
      { error: "مفيش رقم واتساب صالح للجهة دي. ضيف الرقم في بيانات الطالب الأول." },
      { status: 400 }
    );
  }

  const { error: logError } = await admin.from("whatsapp_logs").insert({
    teacher_id: assessment.teacher_id,
    student_id: submission.student_id,
    recipient_phone: phone,
    message_type: "grade_report",
    payload: { text: message, target: parsed.data.target, channel: "wa_me" },
    status: "handoff",
    sent_at: new Date().toISOString(),
  });

  if (logError) {
    // الخطأ الخام للتسجيل الخادمي بس، والرد رسالة عامة (بند أمن ٢٠).
    console.error("[grading/whatsapp-log] insert failed:", logError.message);
    return Response.json(
      { error: "تعذر تسجيل الإرسال. حاول تاني بعد شوية." },
      { status: 500 }
    );
  }

  return Response.json({ ok: true }, { status: 200 });
}
