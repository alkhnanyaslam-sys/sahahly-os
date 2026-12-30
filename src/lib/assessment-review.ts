import { buildExplanation } from "@/lib/explanation-core";
import { recordStudentMistakes, type MistakeInput } from "@/lib/student-mistakes";

/**
 * مراجعة تقييم المدرس بعد الاعتماد، وكتابة غلطاته في «أخطائي».
 *
 * القاعدة الحاكمة: مفيش correct/explanation/model_answer بيخرج
 * للطالب قبل ما المدرس يعتمد النتيجة. اللي بيتبني هنا بيتنادى من
 * مسارين بس: اعتماد المدرس (كتابة الأخطاء لحظة الانتقال
 * submitted→approved) وقراءة الطالب لتقييم معتمد أصلًا (عرض +
 * إصلاح رجعي ensure للي اتعتمد قبل الميزة).
 *
 * مصدر التفسير: الشرح المحفوظ على سؤال التقييم نفسه (من البنك
 * وقت الاختيار، أو AI، أو يد المدرس، أو الاستيراد)، وإلا شرح صف
 * البنك المرتبط (bank_question_id)، وإلا model_answer، وإلا بديل
 * buildExplanation الصادق. بيانات البنك بتتقرا بس، ما بتتكتبش.
 */

export interface AssessmentReviewItem {
  question_id: string;
  position: number;
  prompt: string;
  options: string[];
  question_type: "mcq" | "essay";
  points: number;
  chosen: number | null;
  correct_index: number | null;
  is_correct: boolean | null;
  essay_answer: string | null;
  essay_score: number | null;
  explanation: string;
  model_answer: string | null;
}

export interface AssessmentQuestionRow {
  id: string;
  position: number;
  prompt: string;
  options: unknown;
  correct_index: number | null;
  points: number | string;
  question_type: string | null;
  model_answer: string | null;
  explanation?: string | null;
  bank_question_id: string | null;
}

interface AttemptRow {
  student_id: string;
  answers: Record<string, number> | null;
  essay_answers: Record<string, string> | null;
  essay_scores: Record<string, number> | null;
}

function optionsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** أسئلة التقييم + شرح البنك المرتبط بها (قراءة فقط). */
export async function loadAssessmentReviewQuestions(
  // eslint-disable-next-line
  admin: any,
  assessmentId: string
): Promise<{ questions: AssessmentQuestionRow[]; bankById: Map<string, { explanation: string | null; topic: string | null; subject: string | null }> }> {
  // عمود explanation بييجي مع هجرة 086؛ قبل تطبيقها القراءة بيه
  // بتفشل فبنرجع للأعمدة القديمة والشرح من البنك/النموذج/البديل.
  let { data, error } = await admin
    .from("assessment_questions")
    .select("id, position, prompt, options, correct_index, points, question_type, model_answer, explanation, bank_question_id")
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: true });
  if (error) {
    ({ data } = await admin
      .from("assessment_questions")
      .select("id, position, prompt, options, correct_index, points, question_type, model_answer, bank_question_id")
      .eq("assessment_id", assessmentId)
      .order("position", { ascending: true }));
  }
  const questions = (data ?? []) as AssessmentQuestionRow[];
  const bankIds = [
    ...new Set(
      questions
        .map((question) => question.bank_question_id)
        .filter((value): value is string => typeof value === "string" && value.length > 0)
    ),
  ];
  const bankById = new Map<string, { explanation: string | null; topic: string | null; subject: string | null }>();
  if (bankIds.length > 0) {
    const { data: bankRows } = await admin
      .from("question_bank")
      .select("id, explanation, topic, subject")
      .in("id", bankIds);
    for (const row of (bankRows ?? []) as { id: string; explanation: string | null; topic: string | null; subject: string | null }[]) {
      bankById.set(row.id, { explanation: row.explanation, topic: row.topic, subject: row.subject });
    }
  }
  return { questions, bankById };
}

export function buildAssessmentReview(input: {
  questions: AssessmentQuestionRow[];
  bankById: Map<string, { explanation: string | null; topic: string | null; subject: string | null }>;
  attempt: AttemptRow;
  subject: string;
}): { review: AssessmentReviewItem[]; mistakes: MistakeInput[] } {
  const answers = input.attempt.answers ?? {};
  const essayAnswers = input.attempt.essay_answers ?? {};
  const essayScores = input.attempt.essay_scores ?? {};
  const review: AssessmentReviewItem[] = [];
  const mistakes: MistakeInput[] = [];

  for (const question of input.questions) {
    const isEssay = question.question_type === "essay";
    const options = optionsOf(question.options);
    const bank = question.bank_question_id ? input.bankById.get(question.bank_question_id) : undefined;
    const chosen = !isEssay && typeof answers[question.id] === "number" ? answers[question.id] : null;
    const correctIndex = !isEssay && typeof question.correct_index === "number" ? question.correct_index : null;
    const isCorrect = isEssay ? null : chosen !== null && chosen === correctIndex;
    const essayScore = isEssay && typeof essayScores[question.id] === "number" ? essayScores[question.id] : null;
    const points = Number(question.points) || 0;
    const explanation = buildExplanation({
      explanation: question.explanation?.trim() ? question.explanation : bank?.explanation,
      modelAnswer: question.model_answer,
      options,
      correctIndex,
      chosenIndex: chosen,
      topic: bank?.topic,
      subject: bank?.subject ?? input.subject,
      format: isEssay ? "essay" : "mcq",
    }).text;

    review.push({
      question_id: question.id,
      position: question.position,
      prompt: question.prompt,
      options,
      question_type: isEssay ? "essay" : "mcq",
      points,
      chosen,
      correct_index: correctIndex,
      is_correct: isCorrect,
      essay_answer: isEssay ? essayAnswers[question.id] ?? null : null,
      essay_score: essayScore,
      explanation,
      model_answer: question.model_answer ?? null,
    });

    if (!isEssay && isCorrect === false && correctIndex !== null) {
      mistakes.push({
        subject: bank?.subject ?? input.subject,
        topic: bank?.topic ?? null,
        question: question.prompt,
        options,
        correctIndex,
        chosenIndex: chosen,
        format: "mcq",
        modelAnswer: question.model_answer,
        explanation,
      });
    }
  }
  return { review, mistakes };
}

/**
 * كتابة غلطات محاولة معتمدة في «أخطائي». bump لحظة الاعتماد،
 * ensure عند قراءة الطالب لنتيجة معتمدة (إصلاح رجعي بلا تضخيم).
 */
export async function recordAssessmentMistakes(
  // eslint-disable-next-line
  admin: any,
  input: {
    assessmentId: string;
    attempt: AttemptRow;
    subject: string;
    mode: "bump" | "ensure";
    preloaded?: Awaited<ReturnType<typeof loadAssessmentReviewQuestions>>;
  }
) {
  const loaded = input.preloaded ?? (await loadAssessmentReviewQuestions(admin, input.assessmentId));
  const { mistakes } = buildAssessmentReview({
    questions: loaded.questions,
    bankById: loaded.bankById,
    attempt: input.attempt,
    subject: input.subject,
  });
  return recordStudentMistakes(admin, input.attempt.student_id, mistakes, input.mode);
}
