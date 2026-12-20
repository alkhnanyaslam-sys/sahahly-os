/**
 * نماذج الورقة: أرقام بس.
 *
 * قاعدة المالك (20 ديسمبر، 3:48 ص) حرفيًا: المدرس بيختار المادة والدرس وعدد
 * الأسئلة والدرجات، والمنصة بتسحب من البنك وتطلّع النماذج — والنماذج بتغيّر
 * **أرقام بس**. مفيش إعادة صياغة، مفيش تبديل كلمات، مفيش ترتيب اختيارات جديد.
 *
 * عشان القاعدة دي متتزحلقش مع الوقت، الحكم هنا في الكود مش في تعليمة لموديل:
 *  - التبديل بيتم على الأرقام نفسها في النص، دالة حتمية (deterministic).
 *  - بعد التبديل بنحسب «بصمة الصياغة»: النص بعد استبدال كل رقم بـ«#». لو
 *    البصمة اتغيرت، النموذج مرفوض — مش مصحّح.
 *  - سؤال مفيهوش أرقام: النموذج بيطلع بنفس النص بالحرف. لو النماذج بقت متطابقة
 *    في السؤال ده، فهي متطابقة، وده صح.
 *  - رقم مش عارفين نبدّله بأمان: السؤال بيتشال من النموذج ده بدل ما يطلع غلط.
 */

/** رقم لاتيني أو عربي-هندي، مع كسر عشري اختياري وإشارة سالبة اختيارية. */
const NUMBER_RE = /-?[0-9\u0660-\u0669]+(?:[.,][0-9\u0660-\u0669]+)?/g;

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";

function toLatinDigits(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const idx = ARABIC_INDIC.indexOf(ch);
    out += idx >= 0 ? String(idx) : ch;
  }
  return out;
}

/** الأرقام الموجودة في النص، بترتيب ظهورها، كما هي مكتوبة. */
export function numericTokens(text: string): string[] {
  return text.match(NUMBER_RE) ?? [];
}

/**
 * بصمة الصياغة: النص نفسه وكل رقم مكانه «#».
 * مقارنة بصمتين بتقول إن الصياغة متطابقة والفرق أرقام بس.
 */
export function wordingSignature(text: string): string {
  return text.replace(NUMBER_RE, "#").replace(/\s+/g, " ").trim();
}

export function sameWording(a: string, b: string): boolean {
  return wordingSignature(a) === wordingSignature(b);
}

export interface VariantResult {
  /** النص بعد التبديل، أو النص الأصلي لو مفيش أرقام. */
  text: string;
  /** النموذج مقبول؟ */
  ok: boolean;
  /** ليه اترفض، لو اترفض. */
  reason?: "no_numbers" | "unmapped_number" | "wording_changed" | "answer_unresolved";
  /** الأرقام اللي اتغيرت، للتدقيق. */
  changed: { from: string; to: string }[];
}

/**
 * مبدّل رقم واحد: بياخد الرقم (كنص كما هو مطبوع) ويرجّع الرقم الجديد،
 * أو null لو مش عارف يبدّله بأمان. null معناه «شيل السؤال من النموذج ده».
 */
export type NumberMapper = (value: string, index: number) => string | null;

/**
 * يبني نموذج من سؤال البنك: أرقام بس، وكل حاجة تانية زي ما هي.
 *
 * القواعد:
 *  - مفيش أرقام → نفس النص، ok=true، reason='no_numbers'.
 *  - فيه أرقام ومفيش مبدّل → مرفوض (مش بنخمّن).
 *  - مبدّل رجّع null لأي رقم → مرفوض.
 *  - بعد التبديل، الصياغة لازم تكون متطابقة → غير كده مرفوض.
 */
export function makeVariant(original: string, mapper?: NumberMapper): VariantResult {
  const tokens = numericTokens(original);
  if (tokens.length === 0) {
    return { text: original, ok: true, reason: "no_numbers", changed: [] };
  }
  if (!mapper) {
    return { text: original, ok: false, reason: "unmapped_number", changed: [] };
  }

  const changed: { from: string; to: string }[] = [];
  let index = 0;
  const text = original.replace(NUMBER_RE, (match) => {
    const replacement = mapper(match, index);
    index += 1;
    if (replacement === null) return match;
    changed.push({ from: match, to: replacement });
    return replacement;
  });

  if (changed.length !== tokens.length) {
    return { text: original, ok: false, reason: "unmapped_number", changed };
  }
  if (!sameWording(original, text)) {
    return { text: original, ok: false, reason: "wording_changed", changed };
  }
  return { text, ok: true, changed };
}

/** مبدّل جاهز: يضرب كل رقم في معامل ويقرّبه لعدد منازل. */
export function scaleMapper(factor: number, decimals = 2): NumberMapper {
  return (value) => {
    const numeric = Number(toLatinDigits(value).replace(",", "."));
    if (!Number.isFinite(numeric)) return null;
    const scaled = numeric * factor;
    const rounded = Number(scaled.toFixed(decimals));
    return String(rounded).replace(".", ",");
  };
}

/** مبدّل جاهز: يزوّد/ينقّص مقدار ثابت. */
export function offsetMapper(delta: number, decimals = 2): NumberMapper {
  return (value) => {
    const numeric = Number(toLatinDigits(value).replace(",", "."));
    if (!Number.isFinite(numeric)) return null;
    return String(Number((numeric + delta).toFixed(decimals))).replace(".", ",");
  };
}

export interface VariantPlanRow {
  id: string;
  question: string;
  answer: string | null;
  /** معامل التبديل للنموذج ده. */
  factor: number;
}

export interface VariantPlanEntry {
  id: string;
  text: string;
  answer: string | null;
  ok: boolean;
  reason?: VariantResult["reason"];
}

/**
 * يبني نموذج كامل: كل سؤال بيتحوّل بأرقامه، والإجابة بتتحسب بنفس المعامل
 * لو الإجابة رقم. لو الإجابة مش رقم والسؤال فيه أرقام، السؤال بيتشال من
 * النموذج — لأن إجابة مش متأكدين منها أخطر من سؤال ناقص.
 */
export function buildVariant(rows: VariantPlanRow[], factor: number): VariantPlanEntry[] {
  return rows.map((row) => {
    const mapper = scaleMapper(factor);
    const variant = makeVariant(row.question, mapper);
    if (!variant.ok) {
      return { id: row.id, text: row.question, answer: row.answer, ok: false, reason: variant.reason };
    }
    if (variant.reason === "no_numbers") {
      // سؤال مفيهوش أرقام: بيفضل زي ما هو في كل النماذج.
      return { id: row.id, text: row.question, answer: row.answer, ok: true, reason: "no_numbers" };
    }
    const answer = row.answer ?? null;
    const numericAnswer = answer !== null && numericTokens(answer).length === 1 &&
      numericTokens(answer)[0].length === answer.replace(/\s/g, "").length;
    if (answer === null) {
      return { id: row.id, text: variant.text, answer: null, ok: true };
    }
    if (!numericAnswer) {
      // إجابة نصية لسؤال اتغيرت أرقامه: مش بنخمّن.
      return { id: row.id, text: row.question, answer, ok: false, reason: "answer_unresolved" };
    }
    const mapped = mapper(numericTokens(answer)[0], 0);
    if (mapped === null) {
      return { id: row.id, text: row.question, answer, ok: false, reason: "answer_unresolved" };
    }
    return { id: row.id, text: variant.text, answer: mapped, ok: true };
  });
}
