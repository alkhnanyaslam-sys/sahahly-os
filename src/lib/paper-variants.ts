import { makeVariant, type NumberMapper } from "./paper-variants-core";
import { parseNumber, variantValues, verifySpec, type NumericSpec } from "./numeric-spec";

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

/**
 * نموذج من صف البنك: بيتحسب من مواصفة أرقام متحققة، مش بمعامل على الإجابة.
 *
 * القاعدة: مواصفة بترجّع الإجابة المخزّنة على المتغيرات الأصلية = متحققة.
 * غير كده السؤال مايتغيّرش خالص وبيتطبع زي ما هو في كل النماذج، والورقة
 * بتقول السبب.
 */
export interface SpecRowInput {
  id: string;
  question: string;
  answer: string | null;
  options?: unknown;
  correctIndex?: number | null;
  spec: NumericSpec | null;
}

export type SpecRowReason =
  | "no_spec"
  | "answer_not_reproduced"
  | "answer_not_numeric"
  | "wording_changed"
  | "unmapped_number";

export interface SpecVariantRow {
  id: string;
  /** نص السؤال في النموذج ده. */
  text: string;
  /** الإجابة في النموذج ده. */
  answer: string | null;
  /** موضع الإجابة الصحيحة بين الاختيارات، لو اتغيّر. */
  correctIndex: number | null;
  /** النموذج ده مختلف فعلًا عن الأصل؟ */
  changed: boolean;
  /** لو مش مختلف: ليه. */
  reason?: SpecRowReason;
}

function tokenMapper(values: { token: string; to: number }[]): NumberMapper {
  const queue = [...values];
  let cursor = 0;
  return (value) => {
    const next = queue[cursor];
    cursor += 1;
    if (!next) return null;
    if (next.token.trim() !== value.trim()) return null;
    return String(next.to).replace(".", ",");
  };
}

/**
 * يبني صف نموذج واحد. factor=1 معناه الأصل.
 * مفيش مواصفة متحققة → النص زي ما هو، changed=false، والسبب بيتقال.
 */
export function buildSpecVariant(row: SpecRowInput, factor: number): SpecVariantRow {
  if (!row.spec) {
    return { id: row.id, text: row.question, answer: row.answer, correctIndex: row.correctIndex ?? null, changed: false, reason: "no_spec" };
  }
  const verdict = verifySpec(row.spec, row.answer);
  if (!verdict.ok) {
    return {
      id: row.id,
      text: row.question,
      answer: row.answer,
      correctIndex: row.correctIndex ?? null,
      changed: false,
      reason: verdict.reason === "answer_not_numeric" ? "answer_not_numeric" : "answer_not_reproduced",
    };
  }
  if (factor === 1) {
    return { id: row.id, text: row.question, answer: row.answer, correctIndex: row.correctIndex ?? null, changed: false };
  }

  const values = variantValues(row.spec, factor);
  const variant = makeVariant(row.question, tokenMapper(values.givens));
  if (!variant.ok) {
    return {
      id: row.id,
      text: row.question,
      answer: row.answer,
      correctIndex: row.correctIndex ?? null,
      changed: false,
      reason: variant.reason === "wording_changed" ? "wording_changed" : "unmapped_number",
    };
  }

  // موضع الإجابة: لو الإجابة الجديدة موجودة بين الاختيارات، المؤشر بيتحرك
  // معاها. ده اللي بيمنع مفتاح بيعلّم الاختيار الغلط.
  const options = Array.isArray(row.options) ? row.options.map((o) => String(o)) : [];
  let correctIndex = row.correctIndex ?? null;
  if (options.length > 0) {
    const parsedAnswer = parseNumber(values.answer);
    const found = options.findIndex((option) => {
      const value = parseNumber(option);
      return parsedAnswer !== null && value !== null && Math.abs(value - parsedAnswer) < 1e-6;
    });
    correctIndex = found >= 0 ? found : correctIndex;
  }

  return { id: row.id, text: variant.text, answer: values.answer, correctIndex, changed: true };
}

export interface VariantSet {
  index: number;
  factor: number;
  label: string;
  rows: SpecVariantRow[];
  changedCount: number;
  unchanged: { id: string; reason: SpecRowReason }[];
}

const VARIANT_LABELS = ["أ", "ب", "ج", "د"];

/** يبني مجموعة نماذج للورقة كلها. النموذج الأول هو الأصل بمعامل 1. */
export function buildVariantSet(rows: SpecRowInput[], count: number): VariantSet[] {
  const total = Math.max(1, Math.min(4, count));
  const sets: VariantSet[] = [];
  for (let i = 0; i < total; i++) {
    const factor = i === 0 ? 1 : Number((1 + 0.5 * i).toFixed(2));
    const built = rows.map((row) => buildSpecVariant(row, factor));
    sets.push({
      index: i,
      factor,
      label: VARIANT_LABELS[i] ?? String(i + 1),
      rows: built,
      changedCount: built.filter((r) => r.changed).length,
      unchanged: built.filter((r) => !r.changed && r.reason).map((r) => ({ id: r.id, reason: r.reason as SpecRowReason })),
    });
  }
  return sets;
}
