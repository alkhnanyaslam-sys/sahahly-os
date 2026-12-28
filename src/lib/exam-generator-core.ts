/**
 * بوابة تحقق مولّد الامتحانات البنكي (قرار إسلام، 28 ديسمبر 2026).
 *
 * المولّد بيبني امتحان المدرس من البنك، ومفيش سؤال يوصل عين المدرس
 * قبل ما يعدّي البوابة دي: مادة المدرس نفسه، الصف/النظام/الشعبة اللي
 * اختارهم، لغة المادة، الجزئية المطلوبة، إجابة واحدة صحيحة، تفسير
 * موجود، ومصدر موثّق غير تجاري وغير محجوب — في المولّد فقط، من غير
 * مساس برؤية المدرس للتجاري في باقي الأسطح (قراره 28 ديسمبر).
 * اللي يفشل بيترفض وبيتستبدل تلقائيًا من البركة، وسبب الرفض بيتسجل
 * ويرجع للمدرس في skipped بدل ما يختفي.
 */
import { canonicalSubject } from "@/config/subjects";
import { rowVisibleToScope, type StudentGradeScope } from "@/lib/question-grade-core";
import { sourceAllowedForStudent, type StudentSourceGate } from "@/lib/source-books";
import type { BankQuestion } from "@/lib/question-bank-paper";

export interface GeneratorScope extends StudentGradeScope {
  /** مادة المدرس من جلسته — مش اختيار من الشاشة. */
  subject: string;
  /** لغة المادة الصارمة (ar/en/fr/...). */
  language: string;
  /** مفتاح جزئية واحدة (توافق قديم)، أو null للمادة كلها. */
  lessonKey: string | null;
  /** مفاتيح جزئيات متعددة مختارة/مطابقة مدمجة؛ فاضية = بلا تحديد. */
  lessonKeys?: string[];
  sourceBook: string | null;
  /** جزئيات مختارة للدمج: موضوعات/مفاتيح خام من قائمة نظيفة. */
  selectionTopics?: string[];
  selectionLessonKeys?: string[];
}

export type GeneratorRow = BankQuestion & {
  grade?: number | null;
  system?: string | null;
  track?: string | null;
  language?: string | null;
  source_book?: string | null;
  key_multi?: boolean | null;
};

/** إجابة واحدة صحيحة فعلًا: correct_index وحيد داخل الاختيارات، بلا accepted متعدد. */
export function hasSingleCorrectAnswer(row: GeneratorRow): boolean {
  if (row.key_multi === true) return false;
  const accepted = Array.isArray(row.accepted_indices) ? row.accepted_indices : null;
  if (accepted && accepted.length > 1) return false;
  const options = Array.isArray(row.options) ? row.options : [];
  if (row.format === "mcq") {
    if (options.length < 4) return false;
    if (typeof row.correct_index !== "number") return false;
    if (row.correct_index < 0 || row.correct_index >= options.length) return false;
    const correct = options[row.correct_index];
    if (typeof correct !== "string" || !correct.trim()) return false;
    // اختيار تاني بنفس نص الصح = إجابتين صح، مش واحدة.
    const dup = options.some(
      (option, index) =>
        index !== row.correct_index &&
        typeof option === "string" &&
        option.trim() === correct.trim()
    );
    if (dup) return false;
  }
  return true;
}

export function verifyGeneratorQuestion(
  row: GeneratorRow,
  scope: GeneratorScope,
  gate: StudentSourceGate
): { ok: boolean; reason?: string } {
  if (canonicalSubject(row.subject ?? "") !== canonicalSubject(scope.subject)) {
    return { ok: false, reason: "مادة مختلفة عن مادة المدرس" };
  }
  if (!rowVisibleToScope(row, scope)) {
    return { ok: false, reason: "صف/نظام/شعبة مختلفة عن المختار" };
  }
  // لغة صارمة: الصف القديم بلا لغة مسجلة ما يدخلش المولّد — الغياب
  // هنا مش فتح، لأن سؤال بلغة تانية في امتحان المدرس خلط صريح.
  if (!row.language || row.language !== scope.language) {
    return { ok: false, reason: "لغة مختلفة عن لغة المادة أو غير مسجلة" };
  }
  const wantedKeys = scope.lessonKeys && scope.lessonKeys.length > 0
    ? scope.lessonKeys
    : scope.lessonKey
      ? [scope.lessonKey]
      : [];
  const selectionTopics = scope.selectionTopics ?? [];
  if (
    wantedKeys.length > 0 &&
    !wantedKeys.includes(row.lesson_key ?? "") &&
    !selectionTopics.includes((row.topic ?? "").trim())
  ) {
    return { ok: false, reason: "جزئية مختلفة عن المطلوبة" };
  }
  const selectionKeys = scope.selectionLessonKeys ?? [];
  if (
    (selectionTopics.length > 0 || selectionKeys.length > 0) &&
    !selectionTopics.includes((row.topic ?? "").trim()) &&
    !selectionKeys.includes((row.lesson_key ?? "").trim())
  ) {
    return { ok: false, reason: "جزئية مختلفة عن المختارة" };
  }
  if (scope.sourceBook && (row.source_book ?? null) !== scope.sourceBook) {
    return { ok: false, reason: "كتاب مصدر مختلف عن المختار" };
  }
  if (row.answer_status === "held" || row.answer_status === "missing") {
    return { ok: false, reason: "سؤال محجوب أو بلا إجابة موثقة" };
  }
  if (!sourceAllowedForStudent(row.source_book, gate, false)) {
    return { ok: false, reason: "مصدر تجاري/غير موثّق — بره المولّد" };
  }
  if (!row.explanation || !row.explanation.trim()) {
    return { ok: false, reason: "مفيش تفسير" };
  }
  if (!hasSingleCorrectAnswer(row)) {
    return { ok: false, reason: "مش إجابة واحدة صحيحة واضحة" };
  }
  return { ok: true };
}

/**
 * يصفّي البركة بالبوابة ويرجع المقبول + سجل الرفض بأسبابه.
 * الاستبدال تلقائي بطبيعته: الاختيار بعد كده بيشتغل على المقبول بس،
 * فالمرفوض عمره ما يوصل الورقة ومكانه بيتملي من البركة.
 */
export function filterVerifiedForGenerator(
  rows: GeneratorRow[],
  scope: GeneratorScope,
  gate: StudentSourceGate
): { verified: GeneratorRow[]; rejected: { id: string; reason: string }[] } {
  const verified: GeneratorRow[] = [];
  const rejected: { id: string; reason: string }[] = [];
  for (const row of rows) {
    const verdict = verifyGeneratorQuestion(row, scope, gate);
    if (verdict.ok) verified.push(row);
    else rejected.push({ id: row.id, reason: verdict.reason ?? "مرفوض بالبوابة" });
  }
  return { verified, rejected };
}
