/**
 * وسم الإجابة على ورقة الإجابة المطبوعة.
 *
 * القرار (المالك، 2:51 ص): الورقة لازم تقول للمدرس، عند كل إجابة، هل دي
 * إجابة رسمية من الوزارة ولا إجابة مستخرجة/محسوبة. الوسم بيتحط مع كل إجابة،
 * مش في تذييل الصفحة، عشان المدرس ميقدرش يقرا إجابة من غير ما يشوف مصدرها.
 *
 * الحقيقة اللي بنقيسها: البنك فيه إجابات رسمية (منقولة من مصدر الوزارة)
 * وإجابات مستخرجة (اتحسبت أو اتاستخرجت). الاتنين مش زي بعض، والورقة
 * لازم تقول كده بالنص اللي المدرس بيفهمه.
 */

export type AnswerStatus = "official" | "derived" | "missing" | string;

export interface AnswerProvenance {
  /** إجابة معتمدة من الوزارة؟ */
  official: boolean;
  /** الوسم اللي بيتحط جنب الإجابة نفسها. */
  badge: string;
  /** سطر قصير تحت الإجابة يقول مصدرها. */
  note: string;
}

export interface AnswerSource {
  status: AnswerStatus;
  /** رقم الصفحة في المصدر لو معروف. */
  sourcePage?: number | null;
  /** اسم المصدر كما هو مخزّن (وزارة / بنك / ...). */
  source?: string | null;
}

/** الوسم لكل إجابة، من حالة الإجابة في البنك. */
export function answerProvenance(input: AnswerSource): AnswerProvenance {
  const page =
    typeof input.sourcePage === "number" && Number.isFinite(input.sourcePage)
      ? ` (صفحة ${input.sourcePage})`
      : "";

  if (input.status === "official") {
    return {
      official: true,
      badge: "إجابة رسمية",
      note: `منقولة من مصدر الوزارة${page}`,
    };
  }

  if (input.status === "derived") {
    return {
      official: false,
      badge: "إجابة غير رسمية",
      note: `الإجابات دي مش إجابة رسمية من الوزارة. دي إجابة مستخرجة أو محسوبة${page}`,
    };
  }

  return {
    official: false,
    badge: "بدون إجابة موثوقة",
    note: "الإجابة دي مش موثوقة، والورقة مش المفروض تتطبع بيها",
  };
}

/**
 * السطر اللي فوق ورقة الإجابة: بيقول القاعدة مرة واحدة، والوسوم تحت بتطبّقها.
 * مكتوب بلغة المدرس، ومش بيوعد بحاجة الورقة مش بتعملها.
 */
export const ANSWER_SHEET_PROVENANCE_LINE =
  "الإجابات الرسمية منقولة من مصدر الوزارة وبيتحط جنبها «إجابة رسمية». الإجابات المستخرجة أو المحسوبة مش إجابات رسمية من الوزارة، وبيتحط جنبها «إجابة غير رسمية». راجعها قبل ما توزّع الورقة.";

/** الورقة فيها إجابة واحدة على الأقل مش رسمية؟ */
export function hasDerivedAnswers(rows: { answer_status: AnswerStatus }[]): boolean {
  return rows.some((row) => row.answer_status === "derived");
}
