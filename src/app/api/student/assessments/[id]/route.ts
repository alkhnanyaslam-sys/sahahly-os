import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { isEssay, scoreAttempt } from "@/lib/assessment-scoring";

export const runtime = "nodejs";

const MIN_JUSTIFY = 10;

const submitSchema = z.object({
  answers: z.record(z.string(), z.number().int().min(0).max(9)),
  essay_answers: z.record(z.string(), z.string().max(10000)).optional(),
  justify_text: z.string().max(5000).optional(),
});

async function studentAccess(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("students")
    .select("id, teacher_id, group_id, is_active")
    .eq("portal_user_id", userId)
    .maybeSingle<{ id: string; teacher_id: string; group_id: string | null; is_active: boolean }>();
  return data;
}

async function loadAssessment(assessmentId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("assessments")
    .select("id, teacher_id, group_id, title, total_marks, deadline, answer_mode, archived_at")
    .eq("id", assessmentId)
    .maybeSingle();
  return data;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const { id } = await context.params;
  const access = await studentAccess(student.userId);
  if (!access) {
    return Response.json({ error: "مفيش صف طالب مربوط بحسابك. كلّم مدرسك." }, { status: 404 });
  }
  if (!access.is_active) {
    return Response.json({ error: "حسابك مش مفعّل. كلّم المدرس." }, { status: 403 });
  }

  const assessment = await loadAssessment(id);
  if (!assessment || assessment.archived_at) {
    return Response.json({ error: "الاختبار مش موجود." }, { status: 404 });
  }
  if (!assessment.group_id || assessment.group_id !== access.group_id) {
    return Response.json({ error: "الاختبار ده مش لمجموعتك." }, { status: 403 });
  }

  const admin = createAdminClient();
  const [{ data: questions }, { data: attempt }] = await Promise.all([
    admin
      .from("assessment_questions")
      .select("id, position, prompt, options, points, question_type")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    admin
      .from("assessment_attempts")
      .select("answers, essay_answers, essay_scores, mcq_score, justify_text, score, max_score, status, submitted_at, approved_at, teacher_note")
      .eq("assessment_id", id)
      .eq("student_id", student.userId)
      .maybeSingle(),
  ]);

  if (!questions || questions.length === 0) {
    return Response.json({ error: "الاختبار ده لسه مفيش فيه أسئلة." }, { status: 409 });
  }

  // الخيار الصح ما بيخرجش للطالب قبل التسليم.
  const safeQuestions = questions.map((question) => ({
    id: question.id,
    position: question.position,
    prompt: question.prompt,
    options: question.options as string[],
    points: Number(question.points),
    question_type: question.question_type === "essay" ? "essay" : "mcq",
  }));

  return Response.json({
    ok: true,
    assessment: {
      id: assessment.id,
      title: assessment.title,
      deadline: assessment.deadline,
      answer_mode: assessment.answer_mode,
      total_marks: assessment.total_marks,
    },
    questions: safeQuestions,
    attempt: attempt ?? null,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const { id } = await context.params;
  // سقف تسليم لكل طالب/اختبار: الدرجة بترجع مع كل تسليم، فإعادة
  // التسليم بلا سقف بتحولها لأوراكل تخمين قبل اعتماد المدرس.
  if (!(await allowRequest("student-assessment-submit", `${student.userId}:${id}`, 86_400, 5))) {
    return Response.json({ error: "وصلت لحد مرات التسليم النهاردة. كلّم مدرسك لو محتاج تعديل." }, { status: 429 });
  }
  const access = await studentAccess(student.userId);
  if (!access) {
    return Response.json({ error: "مفيش صف طالب مربوط بحسابك. كلّم مدرسك." }, { status: 404 });
  }
  if (!access.is_active) {
    return Response.json({ error: "حسابك مش مفعّل. كلّم المدرس." }, { status: 403 });
  }

  const assessment = await loadAssessment(id);
  if (!assessment || assessment.archived_at) {
    return Response.json({ error: "الاختبار مش موجود." }, { status: 404 });
  }
  if (!assessment.group_id || assessment.group_id !== access.group_id) {
    return Response.json({ error: "الاختبار ده مش لمجموعتك." }, { status: 403 });
  }
  if (assessment.deadline && new Date(assessment.deadline).getTime() < Date.now()) {
    return Response.json({ error: "ميعاد الاختبار خلص." }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة." }, { status: 400 });
  }
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "البيانات مش مظبوطة." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: questions } = await admin
    .from("assessment_questions")
    .select("id, correct_index, points, options, question_type")
    .eq("assessment_id", id);

  if (!questions || questions.length === 0) {
    return Response.json({ error: "الاختبار ده لسه مفيش فيه أسئلة." }, { status: 409 });
  }

  const existing = await admin
    .from("assessment_attempts")
    .select("id, status")
    .eq("assessment_id", id)
    .eq("student_id", student.userId)
    .maybeSingle();

  if (existing.data?.status === "approved") {
    return Response.json({ error: "الدرجة اتعتمدت خلاص، مش هينفع التسليم يتغير." }, { status: 409 });
  }

  // إجابات لأسئلة مش في الاختبار أو اختيار بره اختياراته ما تتخزنش.
  const answers: Record<string, number> = {};
  for (const question of questions) {
    if (isEssay(question)) continue;
    const chosen = parsed.data.answers[question.id];
    if (chosen === undefined) continue;
    const optionCount = Array.isArray(question.options) ? question.options.length : 0;
    if (chosen < 0 || chosen >= optionCount) {
      return Response.json({ error: "فيه اختيار مش من اختيارات سؤاله." }, { status: 400 });
    }
    answers[question.id] = chosen;
  }
  const justify = (parsed.data.justify_text ?? "").trim();
  const essayQuestions = questions.filter(isEssay);
  // التعليل العام القديم بيتلزم بس لو مفيش أسئلة مقالية بذاتها.
  const needsJustify = assessment.answer_mode === "mcq_essay" && essayQuestions.length === 0;
  if (needsJustify && justify.length < MIN_JUSTIFY) {
    return Response.json(
      { error: "الاختبار ده بيطلب تعليل الإجابة. اكتب سطرين على الأقل." },
      { status: 422 }
    );
  }
  const essayAnswers: Record<string, string> = {};
  for (const question of essayQuestions) {
    const text = (parsed.data.essay_answers?.[question.id] ?? "").trim();
    if (text.length < MIN_JUSTIFY) {
      return Response.json(
        { error: "فيه سؤال مقالي لسه ما اتجاوبش. اكتب إجابتك قبل التسليم." },
        { status: 422 }
      );
    }
    essayAnswers[question.id] = text;
  }

  const scored = scoreAttempt(questions, answers);
  const score = scored.mcqScore;
  const maxScore = scored.maxScore;

  if (scored.answeredMcq === 0 && essayQuestions.length === 0) {
    return Response.json({ error: "مفيش ولا إجابة. جاوب الأول." }, { status: 422 });
  }

  const payload = {
    assessment_id: id,
    student_id: student.userId,
    answers: answers as Record<string, number>,
    essay_answers: essayAnswers,
    essay_scores: {},
    mcq_score: score,
    justify_text: needsJustify ? justify : null,
    score,
    max_score: maxScore,
    status: "submitted" as const,
    submitted_at: new Date().toISOString(),
    approved_at: null,
  };

  // كتابة مشروطة: لو المدرس اعتمد الدرجة بين الفحص والكتابة، التسليم
  // ما يدهسش الاعتماد. upsert الأعمى كان بيعمل كده.
  let writeError: { message: string } | null = null;
  if (existing.data) {
    const { data: updatedRows, error } = await admin
      .from("assessment_attempts")
      .update(payload)
      .eq("id", existing.data.id)
      .neq("status", "approved")
      .select("id");
    if (error) writeError = error;
    else if (!updatedRows || updatedRows.length === 0) {
      return Response.json({ error: "الدرجة اتعتمدت خلاص، مش هينفع التسليم يتغير." }, { status: 409 });
    }
  } else {
    const { error } = await admin.from("assessment_attempts").insert(payload);
    if (error) {
      // تسليم متزامن سبقنا وخلق الصف: دي مش خسارة بيانات، دي إعادة تسليم.
      return Response.json({ error: "تسليمك وصل قبل كده. حدّث الصفحة وشوف نتيجتك." }, { status: 409 });
    }
  }

  if (writeError) {
    return Response.json({ error: "مقدرناش نسجّل إجابتك. جرّب تاني." }, { status: 500 });
  }

  return Response.json({
    ok: true,
    // درجة الاختياري بس لحد ما المدرس يصحح المقالي ويعتمد النتيجة.
    score,
    mcq_score: scored.mcqScore,
    mcq_max: scored.mcqMax,
    essay_max: scored.essayMax,
    max_score: maxScore,
    answered: scored.answeredMcq,
    total: questions.length,
    needs_justify: needsJustify,
    pending_teacher: essayQuestions.length > 0 || needsJustify,
  });
}
