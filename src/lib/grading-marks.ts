/**
 * مطابقة درجات أسئلة التصحيح الآلي مع الدرجة الكلية للامتحان.
 *
 * الموديل ممكن يرجّع max_mark لكل سؤال مجموعها أكبر من الدرجة الكلية
 * (اتشاف حيًا 2026-12-28: 4 أسئلة × 3 = 12 وامتحان درجته 10، فالطالب
 * الصح يظهر «2.5 / 3» ومجموع النهايات لا يساوي الكلي). البرومبت بيطلب
 * العكس، لكن الدرجة رقم بيصل لولي الأمر، فالمطابقة لازم تكون حتمية
 * في السيرفر مش وعدًا من الموديل:
 *
 * 1) لو الـ rubric المعتمد موجود ودرجاته مجموعها يساوي الكلي، درجاته
 *    هي المرجع: max_mark لكل سؤال منه، وawarded تتقصّ عندها.
 * 2) غير كده، لو مجموع max_mark تجاوز الكلي، الكل بيتناسب نزولًا
 *    بنفس النسبة (max وawarded معًا) عشان النسبة اللي الموديل قصدها
 *    تفضل زي ما هي والمجموع يساوي الكلي بالظبط.
 * 3) لو المجموع أقل من الكلي ما بنكبّرش حاجة: سؤال ناقص من الورقة
 *    أو من رد الموديل ما ينفعش يتوزع على باقي الأسئلة في صمت.
 */

export interface QuestionMarks {
  question_number: number;
  max_mark: number;
  awarded_mark: number;
  is_correct: boolean;
}

export interface RubricMarks {
  questions: Array<{ question_number: number; max_mark: number }>;
}

const EPS = 0.01;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function reconcileQuestionMarks<T extends QuestionMarks>(
  questions: T[],
  totalMarks: number,
  rubric?: RubricMarks | null
): T[] {
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || questions.length === 0) {
    return questions;
  }

  const rubricByNumber = new Map<number, number>();
  if (rubric && rubric.questions.length > 0) {
    const rubricTotal = rubric.questions.reduce(
      (sum, q) => sum + (Number.isFinite(q.max_mark) ? q.max_mark : 0),
      0
    );
    if (Math.abs(rubricTotal - totalMarks) <= EPS) {
      for (const q of rubric.questions) {
        if (Number.isFinite(q.max_mark) && q.max_mark > 0) {
          rubricByNumber.set(q.question_number, q.max_mark);
        }
      }
    }
  }

  let reconciled = questions.map((q) => {
    const rubricMax = rubricByNumber.get(q.question_number);
    const maxMark = rubricMax ?? q.max_mark;
    const awarded = Math.max(0, Math.min(q.awarded_mark, maxMark));
    return {
      ...q,
      max_mark: round2(maxMark),
      awarded_mark: round2(awarded),
      is_correct: q.is_correct && awarded >= maxMark - EPS,
    };
  });

  const maxTotal = reconciled.reduce((sum, q) => sum + q.max_mark, 0);
  if (maxTotal > totalMarks + EPS) {
    const factor = totalMarks / maxTotal;
    reconciled = reconciled.map((q) => {
      const maxMark = round2(q.max_mark * factor);
      const awarded = Math.max(0, Math.min(round2(q.awarded_mark * factor), maxMark));
      return {
        ...q,
        max_mark: maxMark,
        awarded_mark: awarded,
        is_correct: q.is_correct && awarded >= maxMark - EPS,
      };
    });
    // فروق التقريب: آخر سؤال يمتص الباقي عشان المجموع يساوي الكلي.
    const drift = round2(
      totalMarks - reconciled.reduce((sum, q) => sum + q.max_mark, 0)
    );
    if (drift !== 0 && reconciled.length > 0) {
      const last = reconciled[reconciled.length - 1];
      const maxMark = round2(last.max_mark + drift);
      if (maxMark > 0) {
        reconciled[reconciled.length - 1] = {
          ...last,
          max_mark: maxMark,
          awarded_mark: Math.min(last.awarded_mark, maxMark),
        };
      }
    }
  }

  return reconciled;
}
