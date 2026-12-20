/**
 * بوابة الشكل: سؤال بيشاور على شكل مش موجود ما ينفعش يتطبع.
 *
 * المولّد بيقرا ورقة فيها «في الدائرة الموضحة» وبينقل العبارة زي ما هي، ومفيش
 * حاجة في المنتج بترسم الدائرة جوه المولّد. فالسؤال بيطلع للطالب بيشاور على
 * حاجة مش قدامه، والمدرس ما يقدرش يصححه.
 *
 * الحل هنا مش وعد في البرومبت — الموديل هيفضل ينقل من الأصل. ده بوابة في الكود:
 * 1) لو العبارة مجرد إشارة («في الدائرة الموضحة،»، «(الشكل المقابل)») بنشيلها
 *    والسؤال بيقف على رجليه بالكلام اللي فيه.
 * 2) لو العبارة هي اللي شايلة المعنى («الشكل المقابل يبين...») بنمسك السؤال
 *    وما يتطبعش، وبنقول للمدرس السبب.
 *
 * ممنوع نألف تفاصيل شكل مش قدامنا. اللي مش متأكدين منه بيتوقف، مش يتخمّن.
 */

/** صيغ الإشارة لشكل أو جدول أو رسم. */
const FIGURE_REFERENCES: RegExp[] = [
  /في\s+الدائرة\s+الموضحة/,
  /الدائرة\s+الموضحة/,
  /الشكل\s+المقابل/,
  /الشكل\s+المجاور/,
  /الشكل\s+الموضح/,
  /في\s+الشكل/,
  /كما\s+بالشكل/,
  /كما\s+في\s+الشكل/,
  /من\s+الرسم/,
  /الرسم\s+المقابل/,
  /الرسم\s+البياني/,
  /المنحنى\s+المقابل/,
  /الجدول\s+المقابل/,
  /الجدول\s+المجاور/,
  /في\s+الجدول/,
  // «التالية» لوحدها مش إشارة شكل («أكمل العبارات التالية» سؤال كامل)،
  // فبنمسكها بس لما تكون واصفة لدوائر أو أشكال أو رسوم.
  /(?:الدوائر|الأشكال|الرسوم|المنحنيات|الجداول)\s+(?:الكهربية\s+|البيانية\s+|الموضحة\s+)?(?:التالية|المجاورة|المرفقة)/,
  /(?:هذه|تلك)\s+(?:الدوائر|الأشكال|الرسوم|المنحنيات|الجداول)/,
  /أي\s+من\s+(?:هذه|تلك)\s+(?:الدوائر|الأشكال|الرسوم)/,
  /(?:المرفق|المرفقة)\s+(?:أدناه|بالمذكرة)/,
  // صيغ اتشافت في بنك أسئلة حقيقي (صفحة فيزياء مصورة) وعدّت من البوابة وهي
  // بتشاور على شكل مش موجود: «ما الشكل الذي يعبر عن...»، «ما الشكل البياني
  // الصحيح للعلاقة...». الاتنين اتعلّموا «متحقق» بعد كده، وده أسوأ من السكوت:
  // شارة ثقة على سؤال الطالب مش شايف شكله.
  /الشكل\s+البياني/,
  /الشكل\s+(?:الذي|التي|التالي|الآتي|الصحيح|المرفق|أدناه)/,
  /أي\s+(?:شكل|رسم|منحنى)\s+(?:من|التالي|الآتي|صحيح)/,
  /(?:الرسم|المنحنى)\s+(?:الذي|التي|التالي|الآتي|الصحيح)/,
  // إشارات بالفرنساوي والإنجليزي: أوراق اللغات في البنك فيها أسئلة فيزياء
  // وكيمياء مطبوعة بالفرنساوي (ans_math_obj فيه الكيمياء باللغة الفرنسية).
  // سؤال حقيقي «... comme dans la figure» عدّى من البوابة قبل كده وهو بيشاور
  // على شكل مش موجود، واتعلّم متحقق.
  /dans\s+la\s+figure/i,
  /sur\s+la\s+figure/i,
  /d'apr[èe]s\s+la\s+figure/i,
  /comme\s+(?:le\s+montre|indiqu[ée]|montr[ée])/i,
  /figure\s+ci-(?:dessous|contre|apr[èe]s)/i,
  /sch[ée]ma\s+(?:ci-|suivant|contre)/i,
  /in\s+the\s+(?:figure|diagram)/i,
  /as\s+shown\s+(?:in|below)/i,
  /(?:figure|diagram)\s+(?:below|above)/i,
];

/** حروف/كلمات ربط بنشيلها مع العبارة عشان الجملة تفضل سليمة. */
const LEADING_CONNECTORS = /^\s*(?:و|ثم|أيضا|أيضًا|كما|حيث)\s+/;
const TRAILING_PUNCT = /^[\s،,.:;؛]*/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface FigureGateResult {
  /** السؤال فيه إشارة لشكل. */
  hasReference: boolean;
  /** نص السؤال بعد ما شيلنا الإشارة، لو الشيل كان آمن. */
  text: string;
  /** true لو النص الجديد بيقف على رجليه من غير الشكل. */
  safe: boolean;
  /** سبب بالعربي يتعرض للمدرس لما السؤال يتوقف. */
  reason: string;
}

function tidy(text: string): string {
  return text
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([،,.:;؛؟])/g, "$1")
    .replace(/^[\s،,.:;؛-]+/, "")
    .trim();
}

export function gateFigureReference(input: string): FigureGateResult {
  const original = input ?? "";
  if (!FIGURE_REFERENCES.some((pattern) => pattern.test(original))) {
    return { hasReference: false, text: original, safe: true, reason: "" };
  }

  let text = original;

  // 1) أقواس فيها إشارة للشكل: تتشال بالكامل.
  text = text.replace(/[（(][^（）()]*?(?:الشكل|الرسم|الجدول|الدائرة الموضحة)[^（）()]*?[)）]/g, " ");

  // 2) إشارة في أول السؤال: «في الدائرة الموضحة، ...» -> «...»
  for (const pattern of FIGURE_REFERENCES) {
    const leading = new RegExp(
      `^\\s*(?:و\\s+)?(?:${pattern.source})\\s*[،,:؛]?\\s*`
    );
    text = text.replace(leading, "");
  }

  // 3) إشارة في آخر السؤال: «... كما بالشكل.» -> «...»
  for (const pattern of FIGURE_REFERENCES) {
    const trailing = new RegExp(`\\s*(?:${pattern.source})\\s*[.؟!]?\\s*$`);
    text = text.replace(trailing, "");
  }

  text = tidy(text.replace(LEADING_CONNECTORS, "").replace(TRAILING_PUNCT, ""));

  // الإشارة اللي فضلت جوه الجملة هي اللي شايلة المعنى: السؤال بيتوقف.
  const stillHasReference = FIGURE_REFERENCES.some((pattern) => pattern.test(text));

  // نص قصير أوي بعد الشيل غالبًا معناه إن الشكل كان هو السؤال نفسه.
  const tooShort = text.replace(/\s/g, "").length < 25;

  // «الشكل المقابل يبين...» لو شيلنا «الشكل المقابل» يفضل فعل من غير فاعل
  // («يبين ثلاث مكثفات») وده مش سؤال كامل. الحالة دي بتتوقف مش تتطبع.
  const danglingSubject = /^(?:يبين|يوضح|يمثل|يظهر|نلاحظ|يلاحظ|يتضح)\s/.test(text);

  if (stillHasReference || tooShort || danglingSubject) {
    return {
      hasReference: true,
      text: original,
      safe: false,
      reason: "السؤال بيشاور على شكل أو جدول مش موجود، ومينفعش يتقال بالكلام من غيره.",
    };
  }

  return {
    hasReference: true,
    text,
    safe: true,
    reason: "اتشالت إشارة الشكل والسؤال بقى واقف على رجليه بالكلام.",
  };
}

/** العبارة اللي بتشاور على الشكل، زي ما هي في النص — للتقرير مش للتعديل. */
export function findFigureReference(text: string): string | null {
  const value = text ?? "";
  for (const pattern of FIGURE_REFERENCES) {
    const match = value.match(pattern);
    if (match) return match[0];
  }
  return null;
}

/** كشف سريع من غير تعديل، للمكان اللي محتاج يعرف بس. */
export function hasFigureReference(text: string): boolean {
  return FIGURE_REFERENCES.some((pattern) => pattern.test(text ?? ""));
}

export const FIGURE_GATE_REASON = "السؤال بيشاور على شكل أو جدول مش موجود، ومينفعش يتقال بالكلام من غيره.";
