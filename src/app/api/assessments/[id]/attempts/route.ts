import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";

const patchSchema = z.object({
  attempt_id: z.string().uuid(),
  score: z.number().min(0).max(1000).optional(),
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const { id } = await context.params;
  const assessment = await ownedAssessment(id, auth.teacherId);
  if (!assessment) return Response.json({ error: "الواجب مش موجود." }, { status: 404 });

  const admin = createAdminClient();
  const [{ data: questions }, { data: attempts }] = await Promise.all([
    admin
      .from("assessment_questions")
      .select("id, position, prompt, options, correct_index, points")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    admin
      .from("assessment_attempts")
      .select("id, student_id, answers, justify_text, score, max_score, status, teacher_note, submitted_at, approved_at")
      .eq("assessment_id", id)
      .order("submitted_at", { ascending: false }),
  ]);

  const studentIds = (attempts ?? []).map((attempt) => attempt.student_id);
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

  const rows = (attempts ?? []).map((attempt) => {
    const answers = (attempt.answers ?? {}) as Record<string, number>;
    const detail = (questions ?? []).map((question) => {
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
      };
    });
    return {
      id: attempt.id,
      student_id: attempt.student_id,
      student_name: names.get(attempt.student_id) ?? "طالب",
      score: Number(attempt.score),
      max_score: Number(attempt.max_score),
      status: attempt.status,
      teacher_note: attempt.teacher_note,
      submitted_at: attempt.submitted_at,
      approved_at: attempt.approved_at,
      justify_text: attempt.justify_text,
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

  const admin = createAdminClient();
  const { data: attempt } = await admin
    .from("assessment_attempts")
    .select("id, max_score")
    .eq("id", parsed.data.attempt_id)
    .eq("assessment_id", id)
    .maybeSingle();

  if (!attempt) return Response.json({ error: "التسليم مش موجود." }, { status: 404 });

  const update: Record<string, unknown> = {};
  if (typeof parsed.data.score === "number") {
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

  return Response.json({ ok: true });
}
