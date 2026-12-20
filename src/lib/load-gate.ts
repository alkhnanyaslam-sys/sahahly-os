/**
 * بوابة التحميل: الفحص اللي بيتشغّل على ملف الصفوف قبل ما تدخل قاعدة البيانات.
 *
 * السبب (21:10، بعد ما البنك كبر من ٦٠٨٧ لـ٧٧١٢ صف): بوابة الشكل كانت متوصّلة
 * بمسار الكويز بس، فالصفوف اللي دخلت من مسارات تانية جابت إشارات لشكل بالفرنسي
 * والإنجليزي ومعهاش شكل، والعدد رجع من ٠ لاتيني لـ٣٨. البوابة بتحمي الباب اللي
 * هي معلّقة عليه، والمحتوى بيدخل من كذا باب.
 *
 * الفحص هنا مش بيصلّح ومش بيحذف: بيقول للّي بيحمّل «الصف ده يتوقف أو يتحمّل
 * ومعه دليل». القرار في مكان واحد، والصفوف اللي بتتوقف بتتسجّل بسببها.
 */

import { findFigureReference } from "./exam-figure-gate";

export interface LoadRow {
  question?: string | null;
  options?: unknown;
  /** صور الشكل المرفقة بالصف. */
  figures?: unknown;
  /** العنصر المطبوع اللي الشكل جزء منه. */
  needs_figure?: boolean | null;
  /** الصف بيقول إن معه شكل. */
  has_figure?: boolean | null;
  /** لغة الصف إن كانت مسجّلة. */
  language?: string | null;
  source?: string | null;
}

export interface LoadVerdict {
  hold: boolean;
  /** أسباب التوقف، كل سبب جملة تتحط في تقرير التحميل. */
  reasons: string[];
}

const LATIN_TEXT = /[A-Za-z]{4,}/;
const ARABIC_TEXT = /[\u0621-\u064A]{3,}/;

/** الصف فيه شكل مرفق فعلًا؟ */
export function hasFigure(row: LoadRow): boolean {
  const f = row.figures;
  if (Array.isArray(f)) return f.length > 0;
  if (typeof f === "string") {
    const t = f.trim();
    return t !== "" && t !== "[]" && t !== "null";
  }
  if (f && typeof f === "object") return Object.keys(f as Record<string, unknown>).length > 0;
  return false;
}

/** لغة الشكل: من وسوم الصور لو موجودة، وإلا من نص السؤال. */
export function figureScript(row: LoadRow): "latin" | "arabic" | "unknown" {
  const figures = Array.isArray(row.figures) ? row.figures : [];
  const labels = figures
    .map((f) => (f && typeof f === "object" ? String((f as Record<string, unknown>).label ?? "") : ""))
    .join(" ");
  if (labels) {
    if (LATIN_TEXT.test(labels) && !ARABIC_TEXT.test(labels)) return "latin";
    if (ARABIC_TEXT.test(labels)) return "arabic";
  }
  const q = row.question ?? "";
  if (LATIN_TEXT.test(q) && !ARABIC_TEXT.test(q)) return "latin";
  if (ARABIC_TEXT.test(q)) return "arabic";
  return "unknown";
}

/** الشكل لازم يكون مصفوفة غير فاضية: الـ renderer بيقرا المصفوفة بس (Array.isArray). */
export function figureArray(row: LoadRow): unknown[] | null {
  return Array.isArray(row.figures) && row.figures.length > 0 ? row.figures : null;
}

export function checkLoadRow(row: LoadRow): LoadVerdict {
  const reasons: string[] = [];
  const question = row.question ?? "";
  const reference = findFigureReference(question);
  const attached = hasFigure(row);

  // 1) إشارة لشكل من غير شكل: الصف بيتوقف، مش بيتحمّل ويتصلّح بعدين.
  if (reference && !attached) {
    reasons.push(`السؤال بيشاور على شكل («${reference}») ومفيش شكل مرفق`);
  }

  // 2) الصف معلّم إنه محتاج شكل ومفيش شكل.
  if (row.needs_figure === true && !attached) {
    reasons.push("الصف معلّم needs_figure ومفيش شكل مرفق");
  }

  // 3) سؤال لاتيني وشكله عربي (أو العكس): الطالب هيشوف تسميات مش بتاعته.
  if (attached) {
    const script = figureScript(row);
    const latinQuestion = LATIN_TEXT.test(question) && !ARABIC_TEXT.test(question);
    const arabicQuestion = ARABIC_TEXT.test(question) && !LATIN_TEXT.test(question);
    if (latinQuestion && script === "arabic") {
      reasons.push("نص السؤال لاتيني والشكل بتسميات عربية");
    }
    if (arabicQuestion && script === "latin") {
      reasons.push("نص السؤال عربي والشكل بتسميات لاتينية");
    }
  }

  // 4) الصف معلّم has_figure والشكل مش مصفوفة غير فاضية: الصفحة مش هترسم حاجة.
  //    كائن JSON واحد أو نص بيتحسب «معه شكل» في الجدول، والـ renderer بيرميه.
  if (row.has_figure === true && figureArray(row) === null) {
    reasons.push("الصف معلّم has_figure والشكل مش مصفوفة غير فاضية (الـ renderer مش هيرسمه)");
  }

  return { hold: reasons.length > 0, reasons };
}
