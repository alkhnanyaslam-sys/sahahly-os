/**
 * بوابة ترويسة الورقة: تمنع أي بيانات اخترعها الموديل.
 *
 * السبب: في تجربة مقارنة برومبتين، البرومبتين — القديم والجديد — اخترعوا اسم
 * مدرسة وتاريخ امتحان مش موجودين في النص المُدخل. دي أول قاعدة في البرومبت
 * («ممنوع اختراع أسماء مدارس أو تواريخ») وما اتحفظتش. القاعدة المكتوبة في
 * البرومبت نصيحة؛ اللي بيمنع فعلًا هو الفحص ده.
 *
 * المنطق: كل قيمة في الترويسة لازم تكون موجودة في النص الأصلي. لو القيمة مش
 * موجودة، بتتفضّى (مش بتتصحح) وبيتقال للمدرس إنها اتشالت. اللي النص قاله
 * بيفضل زي ما هو بالحرف.
 */

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
const PUNCT = /[^\p{L}\p{N}]+/gu;

function normalize(value: string): string {
  return value
    .replace(DIACRITICS, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(PUNCT, " ")
    .trim()
    .toLowerCase();
}

/** التوكنز اللي بنقارن بيها: كلمات واقعة أو أرقام، بدون حروف جر قصيرة. */
function tokens(value: string): string[] {
  return normalize(value)
    .split(" ")
    .filter((token) => token.length >= 3 || /^\d+$/.test(token));
}

/**
 * القيمة موجودة في المصدر؟
 * - لو المصدر فاضي: مفيش إثبات ⇒ مرفوضة.
 * - الأرقام لازم تتطابق كلها (تاريخ أو زمن مخترع بيتلقط).
 * - الكلمات: لازم نصها على الأقل يظهر في المصدر، والكلمة المميزة (الأطول)
 *   لازم تكون موجودة.
 */
export function supportedBySource(value: string, source: string): boolean {
  const raw = value.trim();
  if (!raw) return true;
  if (!source.trim()) return false;

  const sourceNorm = ` ${normalize(source)} `;
  const valueTokens = tokens(raw);
  if (valueTokens.length === 0) return true;

  const numbers = valueTokens.filter((token) => /\d/.test(token));
  const allNumbersPresent = numbers.every((token) => sourceNorm.includes(token));
  if (numbers.length > 0 && !allNumbersPresent) return false;

  const words = valueTokens.filter((token) => !/\d/.test(token));
  if (words.length === 0) return numbers.length > 0 && allNumbersPresent;

  const present = words.filter((word) => sourceNorm.includes(word));
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), "");
  if (!present.includes(longest)) return false;
  return present.length * 2 >= words.length;
}

export interface HeaderGateResult {
  /** الحقول اللي اتفضّت، بأسمائها للعرض للمدرس. */
  removed: string[];
  /** سطور إضافية اتشالت لأنها مش في الأصل. */
  removedLines: string[];
}

const FIELD_LABELS: Record<string, string> = {
  school: "اسم المدرسة",
  term: "الفصل الدراسي",
  class_name: "الصف",
  subject: "المادة",
  duration: "الزمن",
  date: "التاريخ",
};

export function gateExamHeader<
  T extends {
    school: string;
    term: string;
    class_name: string;
    subject: string;
    duration: string;
    date: string;
    extra_lines: string[];
  }
>(header: T, sourceText: string | undefined): { header: T; gate: HeaderGateResult } {
  const source = sourceText ?? "";
  const gate: HeaderGateResult = { removed: [], removedLines: [] };
  const next: T = { ...header };

  (["school", "term", "class_name", "subject", "duration", "date"] as const).forEach((key) => {
    const value = next[key];
    if (!value) return;
    if (!supportedBySource(value, source)) {
      gate.removed.push(`${FIELD_LABELS[key]}: «${value}»`);
      next[key] = "" as T[typeof key];
    }
  });

  if (Array.isArray(next.extra_lines) && next.extra_lines.length > 0) {
    const kept = next.extra_lines.filter((line) => supportedBySource(line, source));
    const dropped = next.extra_lines.filter((line) => !supportedBySource(line, source));
    if (dropped.length > 0) {
      gate.removedLines.push(...dropped);
      next.extra_lines = kept;
    }
  }

  return { header: next, gate };
}

/** جملة واحدة تتحط للمدرس في coverage_note عشان يعرف إيه اللي اتشال. */
export function headerGateNote(gate: HeaderGateResult): string {
  if (gate.removed.length === 0 && gate.removedLines.length === 0) return "";
  const parts = [...gate.removed, ...gate.removedLines.map((line) => `سطر: «${line}»`)];
  return `اتشال من الترويسة لأنه مش موجود في الأصل: ${parts.join("، ")}.`;
}
