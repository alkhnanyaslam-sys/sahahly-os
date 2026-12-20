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

export type AnswerStatus = "official" | "derived" | "published_third_party" | "missing" | string;

export type ProvenanceTone = "official" | "published" | "derived" | "question_official" | "none";

export interface AnswerProvenance {
  /** إجابة معتمدة من الوزارة؟ */
  official: boolean;
  /** لون الوسم: أخضر للوزارة، أزرق للمنشور في كتاب، أحمر للمستخرج. */
  tone: ProvenanceTone;
  /** الوسم اللي بيتحط جنب الإجابة نفسها. */
  badge: string;
  /** سطر قصير تحت الإجابة يقول مصدرها. */
  note: string;
}

export interface AnswerSource {
  status: AnswerStatus;
  /** حالة الفحص المخزّنة مع الصف (verified / verified_magnitude / verified_key_defective). */
  checkStatus?: string | null;
  /** رقم الصفحة في المصدر لو معروف. */
  sourcePage?: number | null;
  /** اسم المصدر كما هو مخزّن (وزارة / بنك / ...). */
  source?: string | null;
}

/** مصدر الوزارة؟ بنعرفها من نص المصدر المخزّن، مش من حالة الإجابة. */
function isMinistrySource(source?: string | null): boolean {
  if (!source) return false;
  return /وزار|moe\.gov|ministry/i.test(source);
}

/**
 * الوسم لكل إجابة.
 *
 * قاعدة المالك (20 ديسمبر، 4:05 ص): «رسمية من الوزارة» بتتحط بس لما المصدر
 * نفسه ملف من الوزارة. إجابة مطبوعة في كتاب خاص اسمها «إجابة منشورة» ومصدرها
 * مكتوب جنبها. السبب إن المدرس بيسلّم الورقة للطلبة وهو فاكر الوزارة واقفة
 * ورا الإجابة، فالمصدر بيان حقيقة لازم يكون صح.
 */
export function answerProvenance(input: AnswerSource): AnswerProvenance {
  // اسم المصدر ورقم الصفحة اتشالوا من الوسم بقرار صاحب المنصة (20 ديسمبر):
  // الوسم بيقول نوع الإجابة (رسمية / منشورة / محلولة)، مش بيوريه منين جت.
  // المصدر والصفحة أثر بيرجّع للكتاب، والكتاب مش حاجة المستخدم بيشوفها.
  const page = "";
  const source = "";

  if (input.status === "official" && isMinistrySource(source)) {
    return {
      official: true,
      badge: "إجابة رسمية من الوزارة",
      tone: "official",
      note: `منقولة من مصدر الوزارة${page}`,
    };
  }

  if (input.status === "published_third_party") {
    // خلية المفتاح المطبوعة عند الناشر بتخالف إجابته المشروحة، والإجابة
    // اتحققت من المادة نفسها. دي مش «إجابة منشورة» عادية ومش «مفحوصة»:
    // الوسم لازم يقول للطالب إن اللي مطبوع في المصدر مش اللي الورقة بتقوله.
    if (input.checkStatus === "verified_key_defective") {
      return {
        official: false,
        badge: "إجابة منشورة — المفتاح المطبوع معطوب",
        tone: "published",
        note: source
          ? `الحرف المطبوع في «${source}» يخالف إجابته المشروحة، والإجابة هنا اتحققت من المادة${page}`
          : `الحرف المطبوع في المصدر يخالف الإجابة المشروحة، والإجابة هنا اتحققت من المادة${page}`,
      };
    }
    // مفتاح طرف تالت اتفحص بند بند على المادة مش زي إجابة مطبوعة في كتاب
    // اتاخدت زي ما هي. الوسم بيقول الفرق، والمصدر بيتكتب تحت الاتنين.
    const checked = input.checkStatus === "verified";
    return {
      official: false,
      badge: checked ? "إجابة منشورة مفحوصة" : "إجابة منشورة",
      tone: "published",
      note: source
        ? `الإجابة من «${source}»، ${checked ? "واتفحصت بند بند على المادة" : "مش إجابة من الوزارة"}${page}`
        : `الإجابة منشورة في مصدر خارجي، مش إجابة من الوزارة${page}`,
    };
  }

  if (input.status === "official") {
    return {
      official: false,
      badge: "إجابة منشورة",
      tone: "published",
      note: source
        ? `الإجابة مطبوعة في «${source}»${page}، مش إجابة من الوزارة`
        : `الإجابة مطبوعة في المصدر${page}، مش إجابة من الوزارة`,
    };
  }

  // السؤال من ورقة الوزارة، لكن خلية المفتاح المطبوعة كانت معطوبة والإجابة
  // اتعملت على المادة. الوسم بيفصل الحقيقتين: السؤال بتاع الوزارة، الإجابة لأ.
  // تسميتها «إجابة رسمية» هي بالظبط الادّعاء اللي حالة derived اتعملت عشان
  // نتجنبه.
  if (input.status === "derived" && input.checkStatus === "verified_key_defective") {
    return {
      official: false,
      badge: "سؤال الوزارة — الإجابة مستنتجة",
      tone: "question_official",
      note: `السؤال منقولة من ورقة الوزارة، وخلية المفتاح المطبوعة كانت معطوبة، والإجابة اتحققت من المادة${page}`,
    };
  }

  if (input.status === "derived") {
    return {
      official: false,
      badge: "إجابة غير رسمية",
      tone: "derived",
      note: `إجابة مستخرجة أو محسوبة، مش مطبوعة في المصدر${page}`,
    };
  }

  return {
    official: false,
    badge: "بدون إجابة موثوقة",
    tone: "none",
    note: "الإجابة دي مش موثوقة، والورقة مش المفروض تتطبع بيها",
  };
}

/**
 * السطر اللي فوق ورقة الإجابة: بيقول القاعدة مرة واحدة، والوسوم تحت بتطبّقها.
 * مكتوب بلغة المدرس، ومش بيوعد بحاجة الورقة مش بتعملها.
 */
export const ANSWER_SHEET_PROVENANCE_LINE =
  "كل إجابة وجنبها مصدرها: «إجابة منشورة» معناها إن الإجابة مطبوعة في المصدر المكتوب جنبها. «إجابة رسمية من الوزارة» بتتحط بس لما المصدر يكون ملف من الوزارة. «إجابة غير رسمية» معناها إن الإجابة محسوبة أو مستخرجة، مش مطبوعة في المصدر. راجعها قبل ما توزّع الورقة.";

/** الورقة فيها إجابة واحدة على الأقل مش رسمية؟ */
export function hasDerivedAnswers(rows: { answer_status: AnswerStatus }[]): boolean {
  return rows.some((row) => row.answer_status === "derived");
}
