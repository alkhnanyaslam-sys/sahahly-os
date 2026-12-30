import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { essayScoresTotal, isEssay, scoreAttempt } from "@/lib/assessment-scoring";
import { guardTeacherSubjectRequest } from "@/lib/teacher-subject-lock-server";
import { teacherNotificationTitle } from "@/lib/notification-copy";

export const runtime = "nodejs";

const patchSchema = z.object({
  attempt_id: z.string().uuid().optional(),
  approve_all: z.boolean().optional(),
  score: z.number().min(0).max(1000).optional(),
  essay_scores: z.record(z.string(), z.number().min(0).max(1000)).optional(),
  teacher_note: z.string().max(2000).optional(),
  approve: z.boolean().optional(),
});

async function authorize() {
  try {
    return { auth: await requireApiAuth("assessments.manage"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
    return { auth: null, response };
  }
}

async function ownedAssessment(assessmentId: string, teacherId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("assessments")
    .select("id, title, answer_mode, total_marks")
    .eq("id", assessmentId)
    .eq("teacher_id", teacherId)
    .maybeSingle();
  return data;
}

async function notifyApproved(teacherId: string, assessment: any, attempt: any) {
  const admin = createAdminClient();
  const { data: teacher } = await admin.from("teachers").select("name, subject").eq("id", teacherId).maybeSingle();
  const score = Number(attempt.score ?? 0);
  const max = Number(attempt.max_score ?? assessment.total_marks ?? 0);
  await (admin as any).from("notifications").insert({
    teacher_id: teacherId,
    title: teacherNotificationTitle({ teacherName: teacher?.name, subject: teacher?.subject, kind: "result", headline: assessment.title }),
    body: `${teacher?.subject ?? "المادة"} — «${assessment.title}»: ${score} من ${max}. الدرجة محفوظة في «درجاتك عند كل مدرس» ودخلت تقرير مدرسك.`,
    audience: "student",
    audience_user_id: attempt.student_id,
    kind: "assessment_result_approved",
    action_url: "/student/results",
    dedupe_key: `assessment-result-approved:${attempt.id}`,
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    new URL(request.url).searchParams
  );
  if (subjectGuard) return subjectGuard;

  const { id } = await context.params;
  const assessment = await ownedAssessment(id, auth.teacherId);
  if (!assessment) return Response.json({ error: "الواجب مش موجود." }, { status: 404 });

  const admin = createAdminClient();
  const [{ data: questions }, { data: attempts }] = await Promise.all([
    (admin as any)
      .from("assessment_questions")
      .select("id, position, prompt, options, correct_index, points, question_type, model_answer")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    (admin as any)
      .from("assessment_attempts")
      .select("id, student_id, answers, essay_answers, essay_scores, mcq_score, justify_text, score, max_score, status, teacher_note, submitted_at, approved_at, student_code_snapshot, started_at")
      .eq("assessment_id", id)
      .in("status", ["submitted", "approved"])
      .order("submitted_at", { ascending: false }),
  ]);

  const studentIds = ((attempts ?? []) as any[]).map((attempt: any) => attempt.student_id as string);
  const names = new Map<string, string>();
  if (studentIds.length > 0) {
    const { data: profiles } = await admin
      .from("student_profiles")
      .select("user_id, full_name")
      .in("user_id", studentIds);
    for (const profile of profiles ?? []) {
      names.set(profile.user_id as string, (profile.full_name as string) ?? "");
    }
  }

  const rows = ((attempts ?? []) as any[]).map((attempt: any) => {
    const answers = (attempt.answers ?? {}) as Record<string, number>;
    const essayAnswers = (attempt.essay_answers ?? {}) as Record<string, string>;
    const essayScores = (attempt.essay_scores ?? {}) as Record<string, number>;
    const detail = ((questions ?? []) as any[]).map((question: any) => {
      const chosen = answers[question.id];
      return {
        question_id: question.id,
        position: question.position,
        prompt: question.prompt,
        options: question.options as string[],
        correct_index: question.correct_index,
        chosen: typeof chosen === "number" ? chosen : null,
        correct: typeof chosen === "number" && chosen === question.correct_index,
        points: Number(question.points) || 0,
        question_type: question.question_type === "essay" ? "essay" : "mcq",
        essay_answer: essayAnswers[question.id] ?? null,
        model_answer: question.model_answer ?? null,
        essay_score: typeof essayScores[question.id] === "number" ? essayScores[question.id] : null,
      };
    });
    return {
      id: attempt.id,
      student_id: attempt.student_id,
      student_name: names.get(attempt.student_id) ?? "طالب",
      student_code: attempt.student_code_snapshot ?? null,
      score: Number(attempt.score),
      max_score: Number(attempt.max_score),
      status: attempt.status,
      teacher_note: attempt.teacher_note,
      submitted_at: attempt.submitted_at,
      approved_at: attempt.approved_at,
      justify_text: attempt.justify_text,
      mcq_score: attempt.mcq_score === null ? null : Number(attempt.mcq_score),
      essay_scores: (attempt.essay_scores ?? {}) as Record<string, number>,
      detail,
    };
  });

  return Response.json({ ok: true, assessment, questions: questions ?? [], attempts: rows });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const { id } = await context.params;
  const assessment = await ownedAssessment(id, auth.teacherId);
  if (!assessment) return Response.json({ error: "الواجب مش موجود." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة." }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "البيانات مش مظبوطة." },
      { status: 400 }
    );
  }

  // تصحيح/اعتماد محاولات تاريخية بيعدي، والطلب الصريح بمادة تانية لا.
  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  const admin = createAdminClient();
  if (parsed.data.approve_all) {
    const [{ data: questions }, { data: pending }] = await Promise.all([
      admin.from("assessment_questions").select("id, correct_index, points, question_type").eq("assessment_id", id),
      (admin as any).from("assessment_attempts")
        .select("id, student_id, score, max_score, essay_scores, status")
        .eq("assessment_id", id).eq("status", "submitted").limit(5000),
    ]);
    const essayQuestions = (questions ?? []).filter(isEssay);
    const ready = ((pending ?? []) as any[]).filter((attempt) =>
      essayQuestions.every((q: any) => typeof attempt.essay_scores?.[q.id] === "number")
    );
    const blocked = ((pending ?? []) as any[]).length - ready.length;
    if (ready.length) {
      const { error } = await (admin as any).from("assessment_attempts")
        .update({ status: "approved", approved_at: new Date().toISOString() })
        .in("id", ready.map((attempt) => attempt.id)).eq("status", "submitted");
      if (error) return Response.json({ error: "مقدرناش نعتمد النتائج." }, { status: 500 });
      await Promise.allSettled(ready.map((attempt) => notifyApproved(auth.teacherId, assessment, attempt)));
    }
    return Response.json({ ok: true, approved: ready.length, blocked_essay: blocked });
  }
  if (!parsed.data.attempt_id) {
    return Response.json({ error: "اختار تسليمًا أو اعتمد الكل." }, { status: 400 });
  }
  const { data: attempt } = await admin
    .from("assessment_attempts")
    .select("id, student_id, status, score, max_score, answers, mcq_score, essay_scores")
    .eq("id", parsed.data.attempt_id)
    .eq("assessment_id", id)
    .maybeSingle();

  if (!attempt) return Response.json({ error: "التسليم مش موجود." }, { status: 404 });

  const update: Record<string, unknown> = {};
  if (parsed.data.essay_scores) {
    const { data: questions } = await admin
      .from("assessment_questions")
      .select("id, correct_index, points, question_type")
      .eq("assessment_id", id);
    const essayQuestions = (questions ?? []).filter(isEssay);
    const merged = {
      ...((attempt.essay_scores ?? {}) as Record<string, number>),
      ...parsed.data.essay_scores,
    };
    const { total, error: essayError } = essayScoresTotal(questions ?? [], merged);
    if (essayError) return Response.json({ error: essayError }, { status: 422 });
    if (parsed.data.approve && essayQuestions.some((q) => typeof merged[q.id] !== "number")) {
      return Response.json(
        { error: "لسه فيه سؤال مقالي من غير درجة. صحّح كل المقالي قبل الاعتماد." },
        { status: 422 }
      );
    }
    const mcqScore =
      attempt.mcq_score === null
        ? scoreAttempt(questions ?? [], (attempt.answers ?? {}) as Record<string, number>).mcqScore
        : Number(attempt.mcq_score);
    update.essay_scores = merged;
    update.mcq_score = mcqScore;
    update.score = mcqScore + total;
  } else if (typeof parsed.data.score === "number") {
    if (parsed.data.score > Number(attempt.max_score)) {
      return Response.json(
        { error: `الدرجة أكبر من الدرجة النهائية (${attempt.max_score}).` },
        { status: 422 }
      );
    }
    update.score = parsed.data.score;
  }
  if (typeof parsed.data.teacher_note === "string") {
    update.teacher_note = parsed.data.teacher_note.trim() || null;
  }
  if (parsed.data.approve) {
    update.status = "approved";
    update.approved_at = new Date().toISOString();
  }

  if (Object.keys(update).length === 0) {
    return Response.json({ error: "مفيش حاجة تتغير." }, { status: 400 });
  }

  const { error } = await admin
    .from("assessment_attempts")
    .update(update)
    .eq("id", parsed.data.attempt_id);

  if (error) return Response.json({ error: "مقدرناش نحفظ التعديل." }, { status: 500 });
  if (parsed.data.approve && attempt.status !== "approved") {
    await notifyApproved(auth.teacherId, assessment, {
      ...attempt,
      score: typeof update.score === "number" ? update.score : attempt.score,
    }).catch(() => undefined);
  }

  return Response.json({ ok: true, approved: Boolean(parsed.data.approve), in_report: Boolean(parsed.data.approve) });
}
