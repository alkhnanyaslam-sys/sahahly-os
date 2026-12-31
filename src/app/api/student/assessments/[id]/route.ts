import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { isEssay, scoreAttempt } from "@/lib/assessment-scoring";
import { lectureGate, lectureGateError, openSubscription, subscriptionLive } from "@/lib/video-server";
import {
  buildAssessmentReview,
  loadAssessmentReviewQuestions,
  recordAssessmentMistakes,
} from "@/lib/assessment-review";

export const runtime = "nodejs";

const MIN_JUSTIFY = 10;

const submitSchema = z.object({
  student_code: z.string().trim().min(4).max(40),
  answers: z.record(z.string(), z.number().int().min(0).max(9)),
  essay_answers: z.record(z.string(), z.string().max(10000)).optional(),
  justify_text: z.string().max(5000).optional(),
});

async function studentAccess(userId: string, groupId: string | null) {
  if (!groupId) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("students")
    .select("id, teacher_id, group_id, is_active, student_code")
    .eq("portal_user_id", userId).eq("group_id", groupId).eq("is_active", true)
    .maybeSingle<{ id: string; teacher_id: string; group_id: string | null; is_active: boolean; student_code: string }>();
  return data;
}
function codeMatches(input: string, expected: string) {
  return input.trim().toUpperCase() === expected.trim().toUpperCase();
}

async function lectureAssessmentAccess(
  assessment: any,
  access: { id: string; teacher_id: string; group_id: string | null }
) {
  const admin = createAdminClient() as any;
  const { data: lecture } = await admin
    .from("video_lectures")
    .select("id, course_id, sort_order, created_at, teacher_id, group_id, status, expires_at")
    .or(`homework_assessment_id.eq.${assessment.id},exam_assessment_id.eq.${assessment.id}`)
    .maybeSingle();
  if (!lecture) return null;
  if (
    lecture.status !== "published" ||
    lecture.teacher_id !== assessment.teacher_id ||
    lecture.group_id !== assessment.group_id ||
    access.teacher_id !== lecture.teacher_id ||
    access.group_id !== lecture.group_id ||
    (lecture.expires_at && new Date(lecture.expires_at).getTime() <= Date.now())
  ) {
    return Response.json({ error: "واجب/امتحان المحاضرة مش متاح لمجموعتك." }, { status: 403 });
  }
  const [sub, seat] = await Promise.all([
    openSubscription(lecture.teacher_id, admin),
    admin
      .from("video_seat_assignments")
      .select("id")
      .eq("teacher_id", lecture.teacher_id)
      .eq("student_id", access.id)
      .is("released_at", null)
      .maybeSingle(),
  ]);
  if (!subscriptionLive(sub) || !seat.data) {
    return Response.json({ error: "واجب/امتحان المحاضرة لطلاب مقاعد الفيديو بس." }, { status: 403 });
  }
  const { data: roster } = await admin.from("students").select("portal_user_id").eq("id", access.id).maybeSingle();
  const gate = await lectureGate(lecture, access.id, roster?.portal_user_id ?? "", admin);
  if (gate.locked) return Response.json({ error: lectureGateError(gate), gate }, { status: 403 });
  return null;
}

async function loadAssessment(assessmentId: string) {
  const admin = createAdminClient();
  const { data } = await (admin as any)
    .from("assessments")
    .select("id, teacher_id, group_id, title, type, total_marks, deadline, answer_mode, duration_minutes, expected_question_count, archived_at, published_at")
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
  const assessment = await loadAssessment(id);
  if (!assessment || assessment.archived_at || !assessment.published_at) return Response.json({ error: "الاختبار مش موجود." }, { status: 404 });
  const access = await studentAccess(student.userId, assessment.group_id);
  if (!access) return Response.json({ error: "التقييم ده مش لمجموعتك." }, { status: 403 });
  const lectureBlocked = await lectureAssessmentAccess(assessment, access);
  if (lectureBlocked) return lectureBlocked;

  const admin = createAdminClient();
  const [{ data: questions }, { data: attempt }] = await Promise.all([
    admin
      .from("assessment_questions")
      .select("id, position, prompt, options, points, question_type")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    (admin as any)
      .from("assessment_attempts")
      .select("answers, essay_answers, essay_scores, mcq_score, justify_text, score, max_score, status, submitted_at, approved_at, teacher_note, started_at, student_code_snapshot")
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

  // قبل اعتماد المدرس: لا correct ولا explanation ولا model_answer ولا
  // درجات مقالي ولا ملاحظة مدرس بتخرج للطالب. بعد الاعتماد بس المراجعة
  // الكاملة (أخضر صح/أحمر غلط/تفسير) وغلطاتها في «أخطائي».
  const approved = attempt?.status === "approved";
  let review = null;
  if (approved && attempt) {
    const { data: teacher } = assessment.teacher_id
      ? await admin.from("teachers").select("subject").eq("id", assessment.teacher_id).maybeSingle()
      : { data: null };
    const subject = teacher?.subject ?? "مادة المدرس";
    const loaded = await loadAssessmentReviewQuestions(admin, id);
    review = buildAssessmentReview({
      questions: loaded.questions,
      bankById: loaded.bankById,
      attempt: { student_id: student.userId, answers: attempt.answers, essay_answers: attempt.essay_answers, essay_scores: attempt.essay_scores },
      subject,
    }).review;
    // إصلاح رجعي: تقييم اتعتمد قبل الميزة غلطاته تدخل «أخطائي» عند
    // أول فتح، وensure بيمنع أي تضخيم عند الفتح المتكرر.
    await recordAssessmentMistakes(admin, {
      assessmentId: id,
      attempt: { student_id: student.userId, answers: attempt.answers, essay_answers: attempt.essay_answers, essay_scores: attempt.essay_scores },
      subject,
      mode: "ensure",
      preloaded: loaded,
    });
  }

  return Response.json({
    ok: true,
    assessment: {
      id: assessment.id,
      title: assessment.title,
      deadline: assessment.deadline,
      answer_mode: assessment.answer_mode,
      total_marks: assessment.total_marks,
      duration_minutes: assessment.duration_minutes ?? null,
      expected_question_count: assessment.expected_question_count ?? null,
      student_code: access.student_code,
    },
    questions: safeQuestions,
    attempt: attempt
      ? {
          ...attempt,
          essay_scores: approved ? attempt.essay_scores : {},
          teacher_note: approved ? attempt.teacher_note : null,
        }
      : null,
    review,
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
  const assessment = await loadAssessment(id);
  if (!assessment || assessment.archived_at || !assessment.published_at) return Response.json({ error: "الاختبار مش موجود." }, { status: 404 });
  const access = await studentAccess(student.userId, assessment.group_id);
  if (!access) return Response.json({ error: "التقييم ده مش لمجموعتك." }, { status: 403 });
  const lectureBlocked = await lectureAssessmentAccess(assessment, access);
  if (lectureBlocked) return lectureBlocked;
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

  if (!codeMatches(parsed.data.student_code, access.student_code)) {
    return Response.json({ error: "الكود مش بتاعك عند مدرس التقييم ده. هتلاقي كودك في «مدرسيني ومجموعاتي» تحت اسم المدرس والمجموعة." }, { status: 422 });
  }
  const admin = createAdminClient();
  const { data: questions } = await admin
    .from("assessment_questions")
    .select("id, correct_index, points, options, question_type")
    .eq("assessment_id", id);

  if (!questions || questions.length === 0) {
    return Response.json({ error: "الاختبار ده لسه مفيش فيه أسئلة." }, { status: 409 });
  }

  const existing = await (admin as any)
    .from("assessment_attempts")
    .select("id, status, started_at")
    .eq("assessment_id", id)
    .eq("student_id", student.userId)
    .maybeSingle();

  if (existing.data?.started_at && assessment.duration_minutes) {
    const limit = Date.parse(existing.data.started_at) + assessment.duration_minutes * 60000 + 60000;
    if (Date.now() > limit) return Response.json({ error: "وقت الحل خلص." }, { status: 409 });
  }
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
    roster_student_id: access.id,
    student_code_snapshot: access.student_code,
    started_at: existing.data?.started_at ?? new Date().toISOString(),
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
    const { data: updatedRows, error } = await (admin as any)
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
    const { error } = await (admin as any).from("assessment_attempts").insert(payload);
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


export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  let student;
  try { student = await requireApiStudent(); }
  catch (error) { return studentAuthErrorResponse(error) ?? Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 }); }
  const { id } = await context.params;
  const assessment = await loadAssessment(id);
  if (!assessment || assessment.archived_at || !assessment.published_at) return Response.json({ error: "الاختبار مش موجود." }, { status: 404 });
  const access = await studentAccess(student.userId, assessment.group_id);
  if (!access) return Response.json({ error: "التقييم ده مش لمجموعتك." }, { status: 403 });
  const lectureBlocked = await lectureAssessmentAccess(assessment, access);
  if (lectureBlocked) return lectureBlocked;
  const body = await request.json().catch(() => null) as { student_code?: unknown } | null;
  const code = typeof body?.student_code === "string" ? body.student_code : "";
  if (!codeMatches(code, access.student_code)) {
    return Response.json({ error: "اكتب كودك عند مدرس التقييم ده عشان تبدأ. هتلاقيه في «مدرسيني ومجموعاتي»." }, { status: 422 });
  }
  if (assessment.deadline && new Date(assessment.deadline).getTime() < Date.now()) {
    return Response.json({ error: "ميعاد الاختبار خلص." }, { status: 409 });
  }
  const admin = createAdminClient();
  const { data: existing } = await (admin as any).from("assessment_attempts")
    .select("id, status, started_at").eq("assessment_id", id).eq("student_id", student.userId).maybeSingle();
  if (existing?.status === "submitted" || existing?.status === "approved") {
    return Response.json({ error: "انت سلّمت التقييم ده خلاص." }, { status: 409 });
  }
  const startedAt = existing?.started_at ?? new Date().toISOString();
  if (existing) {
    if (!existing.started_at) {
      await (admin as any).from("assessment_attempts").update({
        started_at: startedAt, roster_student_id: access.id,
        student_code_snapshot: access.student_code, status: "in_progress",
      }).eq("id", existing.id);
    }
  } else {
    const { error } = await (admin as any).from("assessment_attempts").insert({
      assessment_id: id, student_id: student.userId, roster_student_id: access.id,
      student_code_snapshot: access.student_code, started_at: startedAt,
      answers: {}, essay_answers: {}, essay_scores: {}, score: 0, max_score: 0, status: "in_progress",
    });
    if (error) return Response.json({ error: "مقدرناش نبدأ التقييم. جرّب تاني." }, { status: 500 });
  }
  return Response.json({ ok: true, started_at: startedAt, duration_minutes: assessment.duration_minutes ?? null });
}
