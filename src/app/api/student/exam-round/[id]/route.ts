import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

const bodySchema = z.object({
  // مفاتيح الإجابات ترتيب السؤال في الجولة (1..ن) زي ما العميل شافه،
  // وقيمتها ترتيب الخيار. السقف 9 عشان سؤال بخيارات أكتر من أربعة
  // مايرفضش التسليم كله؛ التصحيح بيقارن بالمفتاح المخزن أصلًا.
  answers: z.record(z.string(), z.number().int().min(0).max(9)),
});

interface StoredQuestion {
  id: string;
  format: string;
  question: string;
  options: string[];
  correct_index: number | null;
  model_answer: string | null;
  scoring_points: number[] | null;
  explanation: string | null;
  topic: string | null;
}

/** تسليم جولة: بيتصحح هنا، والأسئلة الغلط بتروح لجدول المراجعة. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const admin = createAdminClient();
  const { data: round } = await admin
    .from("exam_rounds")
    .select("id, user_id, subject, questions, status, total")
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle<{
      id: string;
      user_id: string;
      subject: string;
      questions: StoredQuestion[];
      status: string;
      total: number;
    }>();

  if (!round) return Response.json({ error: "الجولة مش موجودة." }, { status: 404 });
  if (round.status !== "in_progress") {
    return Response.json({ error: "الجولة دي اتسلّمت خلاص." }, { status: 409 });
  }

  const questions = round.questions ?? [];
  const answers = parsed.data.answers;
  let score = 0;
  const wrong: StoredQuestion[] = [];

  // السؤال اللي مالوش مفتاح (أسئلة الوزارة المنقولة زي ما هي) مينفعش يتحسب
  // غلط: مفيش إجابة صح نصحح عليها. بيتحسب «مكتوب ومستني تصحيح» بدل ما
  // الطالب يتقاله غلط في سؤال هو جاوبه صح، ويتسجل في جدول المراجعة بلا سبب.
  const isAutoScored = (question: StoredQuestion) =>
    question.correct_index !== null && (question.format ?? "mcq") === "mcq";

  const graded = questions.filter(isAutoScored);
  const written = questions.filter((question) => !isAutoScored(question));

  // العميل مابيشوفش معرّف البنك أبدًا: أسئلة الجولة العامة مرقمة بترتيبها
  // (1..ن) وإجاباته مفاتيحها الترتيب ده. المقارنة بمعرّف البنك المخزن كانت
  // بتخلي كل إجابة «مش موجودة» فتتحسب غلط وتروح لجدول المراجعة بلا سبب.
  questions.forEach((question, index) => {
    if (!isAutoScored(question)) return;
    const chosen = answers[String(index + 1)];
    if (chosen === question.correct_index) score += 1;
    else wrong.push(question);
  });

  const nowIso = new Date().toISOString();
  // eslint-disable-next-line
  const rounds = admin.from("exam_rounds") as any;
  await rounds
    .update({ answers, score, status: "finished", finished_at: nowIso })
    .eq("id", round.id)
    .eq("user_id", student.userId);

  // الأخطاء بتروح لجدول المراجعة المتباعد، بنفس شكل أخطاء الكويز.
  for (const question of wrong) {
    const questionHash = createHash("sha256").update(question.question.trim()).digest("hex");
    const { data: existing } = await admin
      .from("student_mistakes")
      .select("id, times_wrong")
      .eq("user_id", student.userId)
      .eq("question_hash", questionHash)
      .maybeSingle<{ id: string; times_wrong: number | null }>();

    if (existing) {
      await admin
        .from("student_mistakes")
        .update({ times_wrong: (existing.times_wrong ?? 0) + 1, last_wrong_at: nowIso, last_seen_at: nowIso })
        .eq("id", existing.id)
        .eq("user_id", student.userId);
    } else {
      await admin.from("student_mistakes").insert({
        user_id: student.userId,
        subject: round.subject,
        topic: question.topic ?? null,
        question: question.question,
        options: question.options ?? [],
        correct_index: question.correct_index,
        format: question.format ?? "mcq",
        model_answer: question.model_answer ?? "",
        scoring_points: (question.scoring_points ?? []) as unknown as string[],
        explanation: question.explanation ?? "",
        question_hash: questionHash,
        last_wrong_at: nowIso,
        last_seen_at: nowIso,
      });
    }
  }

  return Response.json({
    ok: true,
    score,
    total: graded.length,
    wrong: wrong.length,
    written: written.length,
  });
}
