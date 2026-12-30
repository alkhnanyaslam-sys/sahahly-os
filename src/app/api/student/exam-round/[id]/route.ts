import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { firstZodError } from "@/lib/validation";
import { buildExplanation } from "@/lib/explanation-core";
import { recordStudentMistakes } from "@/lib/student-mistakes";
import { resolveCorrectIndex } from "@/lib/answer-index";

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
  accepted_indices?: number[] | null;
  model_answer: string | null;
  scoring_points: string[] | null;
  explanation: string | null;
  topic: string | null;
  answer_status?: string | null;
}

/**
 * تسليم جولة: بيتصحح هنا، والأسئلة الغلط بتروح «أخطائي»، والمراجعة
 * بترجع مع الرد: الصح أخضر، واختيار الطالب الغلط أحمر، وتفسير لكل
 * سؤال. مفيش أي مفتاح بيخرج قبل التسليم — المراجعة بتتبني هنا بس،
 * بعد انتقال الجولة in_progress→finished مرة واحدة.
 */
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

  // السؤال اللي مالوش مفتاح (أسئلة الوزارة المنقولة زي ما هي) مينفعش يتحسب
  // غلط: مفيش إجابة صح نصحح عليها. بيتحسب «مكتوب ومستني تصحيح» بدل ما
  // الطالب يتقاله غلط في سؤال هو جاوبه صح، ويتسجل في جدول المراجعة بلا سبب.
  const isAutoScored = (question: StoredQuestion) =>
    question.correct_index !== null && (question.format ?? "mcq") === "mcq";

  const graded = questions.filter(isAutoScored);
  const written = questions.filter((question) => !isAutoScored(question));

  // العميل مابيشوفش معرّف البنك أبدًا: أسئلة الجولة العامة مرقمة بترتيبها
  // (1..ن) وإجاباته مفاتيحها الترتيب ده.
  let score = 0;
  const review = questions.map((question, index) => {
    const chosen = typeof answers[String(index + 1)] === "number" ? answers[String(index + 1)] : null;
    const auto = isAutoScored(question);
    // نفس حكم الكويز: نص الإجابة والمجموعة المقبولة، مش الرقم وحده.
    const resolved = auto
      ? resolveCorrectIndex({
          options: question.options ?? [],
          answerText: question.model_answer ?? "",
          stored: question.correct_index,
          acceptedIndices: question.accepted_indices ?? null,
        })
      : null;
    const isCorrect = auto
      ? chosen !== null && Boolean(resolved?.accepted.includes(chosen))
      : null;
    if (isCorrect) score += 1;
    return {
      id: index + 1,
      format: question.format ?? "mcq",
      question: question.question,
      options: question.options ?? [],
      chosen,
      correct_index: resolved?.index ?? null,
      accepted_indices: resolved?.accepted ?? [],
      is_correct: isCorrect,
      explanation: buildExplanation({
        explanation: question.explanation,
        modelAnswer: question.model_answer,
        options: question.options ?? [],
        correctIndex: resolved?.index ?? question.correct_index,
        chosenIndex: chosen,
        topic: question.topic,
        subject: round.subject,
        format: question.format ?? "mcq",
      }).text,
      model_answer: auto ? null : question.model_answer ?? null,
    };
  });
  const wrong = review.filter((item) => item.is_correct === false);

  const nowIso = new Date().toISOString();
  // انتقال مشروط: تسليم متزامن من تبويبين ما يصححش مرتين ولا يزوّد
  // عدّادات «أخطائي» مرتين؛ اللي يكسب الانتقال هو اللي بيكمل.
  // eslint-disable-next-line
  const rounds = admin.from("exam_rounds") as any;
  const { data: finishedRows, error: finishError } = await rounds
    .update({ answers, score, status: "finished", finished_at: nowIso })
    .eq("id", round.id)
    .eq("user_id", student.userId)
    .eq("status", "in_progress")
    .select("id");
  if (finishError) {
    return Response.json({ error: "مقدرناش نسلّم الجولة. جرّب تاني." }, { status: 500 });
  }
  if (!finishedRows || finishedRows.length === 0) {
    return Response.json({ error: "الجولة دي اتسلّمت خلاص." }, { status: 409 });
  }

  // الأخطاء بتروح «أخطائي» بالكاتب الموحّد: dedupe وتفسير مضمون.
  if (wrong.length > 0) {
    await recordStudentMistakes(
      admin,
      student.userId,
      wrong.map((item) => {
        const stored = questions[item.id - 1];
        return {
          subject: round.subject,
          topic: stored?.topic ?? null,
          question: item.question,
          options: item.options,
          correctIndex: item.correct_index,
          chosenIndex: item.chosen,
          format: "mcq",
          modelAnswer: stored?.model_answer ?? "",
          explanation: item.explanation,
          answerStatus: stored?.answer_status ?? null,
        };
      }),
      "bump"
    );
  }

  return Response.json({
    ok: true,
    score,
    total: graded.length,
    wrong: wrong.length,
    written: written.length,
    review,
  });
}
