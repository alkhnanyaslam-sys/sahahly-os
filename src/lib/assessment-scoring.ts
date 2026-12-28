/**
 * حساب درجات امتحان المدرس الإلكتروني (اختياري + مقالي).
 * الاختياري يتصحح آليًا هنا، والمقالي درجته بيد المدرس فقط —
 * عمره ما بيتحسب آليًا ولا بيتحط له صفر نهائي قبل مراجعة المدرس.
 */

export interface ScorableQuestion {
  id: string;
  question_type?: string | null;
  correct_index: number | null;
  points: number | string;
}

export interface AttemptScore {
  mcqScore: number;
  mcqMax: number;
  essayMax: number;
  maxScore: number;
  answeredMcq: number;
  totalMcq: number;
  totalEssay: number;
}

export function isEssay(question: ScorableQuestion): boolean {
  return question.question_type === "essay";
}

export function scoreAttempt(
  questions: ScorableQuestion[],
  answers: Record<string, number>
): AttemptScore {
  let mcqScore = 0;
  let mcqMax = 0;
  let essayMax = 0;
  let answeredMcq = 0;
  let totalMcq = 0;
  let totalEssay = 0;

  for (const question of questions) {
    const points = Number(question.points) || 0;
    if (isEssay(question)) {
      essayMax += points;
      totalEssay += 1;
      continue;
    }
    totalMcq += 1;
    mcqMax += points;
    const chosen = answers[question.id];
    if (typeof chosen === "number") {
      answeredMcq += 1;
      if (chosen === question.correct_index) mcqScore += points;
    }
  }

  return {
    mcqScore,
    mcqMax,
    essayMax,
    maxScore: mcqMax + essayMax,
    answeredMcq,
    totalMcq,
    totalEssay,
  };
}

/**
 * درجة المقالي من المدرس: كل سؤال مقالي درجته بين صفر ودرجته الكاملة.
 * بيرجع مجموع المقالي، أو رسالة خطأ لو أي درجة بره مداها أو لسؤال مش مقالي.
 */
export function essayScoresTotal(
  questions: ScorableQuestion[],
  essayScores: Record<string, number>
): { total: number; error: string | null } {
  const essayById = new Map(
    questions.filter(isEssay).map((question) => [question.id, Number(question.points) || 0])
  );
  let total = 0;
  for (const [questionId, value] of Object.entries(essayScores)) {
    const max = essayById.get(questionId);
    if (max === undefined) {
      return { total: 0, error: "فيه درجة لسؤال مش مقالي في الامتحان ده." };
    }
    if (typeof value !== "number" || Number.isNaN(value) || value < 0 || value > max) {
      return { total: 0, error: `درجة السؤال المقالي لازم تكون بين صفر و${max}.` };
    }
    total += value;
  }
  return { total, error: null };
}
