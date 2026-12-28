/**
 * إصلاح أثر ترتيب الألف في نصوص وزارة التربية والتعليم.
 *
 * المشكلة: طبقة النص في ملفات الوزارة بتطلع فيها الهمزة والألف ملزوقين بترتيب
 * غلط: «األسبوع» بدل «الأسبوع»، و«اإلدارة» بدل «الإدارة». الباقي في الملف
 * سليم. ده أثر خط إنتاج الملف نفسه، مش عيب في القراءة.
 *
 * القياس (من الوكيل اللي فحص 138 ورقة من 1465): 56% من الملفات فيها الأثر ده
 * بس، و11% تالفة فعليًا، و12% صور بدون طبقة نص، و3% سليمة. يعني الأغلبية
 * بتتصلح باسبتدالين ثابتين من غير أي موديل.
 *
 * القاعدة المهمة: الدالة دي بتتنفذ على آلاف الملفات، فكل استبدال فيها لازم
 * يكون محصور ومعدود. مفيش «تنضيف ذكي»، ومفيش مساس بأي حاجة تانية، والاستبدال
 * الغلط أسوأ من النص المكسور لأنه بيبان صح.
 */

export interface RepairRule {
  /** النمط اللي بيتشال. */
  from: RegExp;
  /** اللي بيتحط مكانه. */
  to: string;
  /** مفتاح للعدّ في التقرير. */
  key: string;
}

/**
 * الأنماط الثلاثة اللي اتأكدنا منها بقراءة ملف مصلَّح بالكامل.
 * ملحوظة: «األ» مش بتتصلح لو الكلمة أصلها «األ…» بمعنى تاني — مفيش كلمة عربية
 * سليمة بتبدأ بـ«األ» غير الأثر ده، فالقاعدة آمنة في حدود العربية الفصحى.
 */
export const ALEF_ORDER_RULES: RepairRule[] = [
  { from: /األ/g, to: "الأ", key: "األ→الأ" },
  { from: /اإل/g, to: "الإ", key: "اإل→الإ" },
  { from: /اآل/g, to: "الآ", key: "اآل→الآ" },
  // «اال» بتيجي من «الا» اللي اتقلبت: «االختبار» ← «الاختبار».
  { from: /اال/g, to: "الا", key: "اال→الا" },
];

export interface RepairResult {
  text: string;
  /** عدد كل استبدال، عشان يتسجل على الصف ويتشاف لو القاعدة غلطت. */
  counts: Record<string, number>;
  /** إجمالي الاستبدالات. */
  total: number;
}

/** بيصلح النص ويرجّع معاه عدّاد لكل قاعدة. */
export function repairAlefOrder(input: string): RepairResult {
  let text = input;
  const counts: Record<string, number> = {};
  let total = 0;

  for (const rule of ALEF_ORDER_RULES) {
    const matches = text.match(rule.from);
    const n = matches ? matches.length : 0;
    if (n > 0) {
      text = text.replace(rule.from, rule.to);
      counts[rule.key] = n;
      total += n;
    }
  }

  return { text, counts, total };
}

/**
 * هل النص محتاج إصلاح؟ بيتسأل قبل ما نعدّل، عشان الملفات السليمة (3%) تتسجل
 * كسليمة بدل ما تتعدل من غير سبب.
 */
export function needsAlefRepair(input: string): boolean {
  return ALEF_ORDER_RULES.some((rule) => { rule.from.lastIndex = 0; return rule.from.test(input); });
}

/**
 * النص ده يتحوّل للموديل ولا لأ؟ الملفات اللي فيها تلف حقيقي (11%) بترجع
 * «needs_vision» حتى بعد الإصلاح، واللي فيها أثر بس بترجع «text_ok».
 * الحكم هنا مبدئي وبني على علامات ظاهرة، مش على تخمين:
 *  - نسبة الحروف العربية في النص.
 *  - وجود كلمات مقطوعة (حرف واحد بين مسافتين) بنسبة عالية.
 */
export function classifyTextQuality(input: string): {
  verdict: "text_ok" | "needs_vision" | "empty";
  arabicRatio: number;
  shortTokens: number;
} {
  const trimmed = input.trim();
  if (trimmed.length < 40) return { verdict: "empty", arabicRatio: 0, shortTokens: 0 };

  const chars = [...trimmed];
  const arabic = chars.filter((c) => /[\u0621-\u064A]/.test(c)).length;
  const arabicRatio = arabic / chars.length;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const shortTokens = tokens.filter((t) => [...t].length === 1).length;

  // التلف الحقيقي في ملفات الوزارة بيبان ككلمات مقطوعة كتير، مش كأثر ألف.
  const fragmented = tokens.length > 20 && shortTokens / tokens.length > 0.25;
  if (arabicRatio < 0.4 || fragmented) {
    return { verdict: "needs_vision", arabicRatio, shortTokens };
  }
  return { verdict: "text_ok", arabicRatio, shortTokens };
}
