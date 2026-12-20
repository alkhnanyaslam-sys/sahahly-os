/**
 * آلة تبديل الأرقام: بصمة الصياغة والاستبدال الحتمي.
 *
 * الفكرة: النص بيتغيّر في الأرقام بس. بعد كل تبديل بنحسب بصمة الصياغة (كل
 * رقم مكانه «#») ونقارنها بالأصل — لو اختلفت، النموذج مرفوض. ده فخّ على كود
 * التبديل نفسه، مش على موديل.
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

