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
  /** حرف الإجابة المطبوع. */
  key_letter?: string | null;
  /** فهرس الاختيار الصح في options. */
  correct_index?: number | null;
  /** سبب مكتوب لاختلاف الحرف المطبوع عن اللي بنصحح بيه. */
  audit_note?: string | null;
  /** نوع الصف: true_false بيحمل t/f مش حروف خيارات. */
  format?: string | null;
  /** لغة الصف إن كانت مسجّلة. */
  language?: string | null;
  source?: string | null;
}

export interface LoadVerdict {
  hold: boolean;
  /** أسباب التوقف، كل سبب جملة تتحط في تقرير التحميل. */
  reasons: string[];
  /** ملاحظات مش موقفة: الصف بيتحمّل، والسبب مكتوب. */
  warnings: string[];
  /** اختلاف الحرف والفهرس: مفيش، موثّق، ولا صامت. */
  mismatch: "none" | "documented" | "silent";
}

/** عدّاد على مستوى الملف كله: كام اتوقف، وكام اختلافه موثّق، وكام صامت. */
export function summarizeLoadVerdicts(verdicts: LoadVerdict[]) {
  let held = 0;
  let warned = 0;
  let documented = 0;
  let silent = 0;
  for (const v of verdicts) {
    if (v.hold) held += 1;
    if (v.warnings.length > 0) warned += 1;
    if (v.mismatch === "documented") documented += 1;
    if (v.mismatch === "silent") silent += 1;
  }
  return { rows: verdicts.length, held, warned, documentedMismatch: documented, silentMismatch: silent };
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

const LETTER_INDEX: Record<string, number> = { أ: 0, ا: 0, ب: 1, ج: 2, د: 3, هـ: 4, ه: 4 };

/** فهرس الاختيار اللي حرف الإجابة بيشاور عليه، أو null لو الحرف مش مفهوم. */
export function letterIndex(letter: string | null | undefined): number | null {
  const k = (letter ?? "").trim();
  if (!k) return null;
  const c = k[0];
  if (c in LETTER_INDEX) return LETTER_INDEX[c];
  if (/[A-Za-z]/.test(c)) return c.toUpperCase().charCodeAt(0) - 65;
  return null;
}

export function checkLoadRow(row: LoadRow): LoadVerdict {
  const reasons: string[] = [];
  const warnings: string[] = [];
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

  // 5) حرف الإجابة والفهرس بيتخالفوا: الصف بيصحح إجابة تانية غير اللي بيعرضها.
  //    ده أخطر من صف ناقص، لأن الصف بيطبع وبيصحح غلط.
  //    والفرق بين الموثّق والصامت هو الفرق بين بوابة بتتسمع وبوابة بتتعوّد عليها.
  //    `key_letter` هو حرف الكتاب المطبوع و`correct_index` هو اللي بنصحح بيه،
  //    فاختلافهم مشروع لما الكتاب نفسه غلط والاشتقاق أثبته. لكن المشروع لازم
  //    يبقى مكتوب في `audit_note`. صف بيتصحح على غير اللي بيعرضه من غير سبب
  //    مكتوب هو اللي البوابة موجودة عشانه. ولو رفضنا الاتنين بنفس الشكل، الناس
  //    هتتعلم إن الرفض ضوضاء، والاختلاف الصامت اللي هيظهر بعد شهر هيمشي معاهم.
  const options = Array.isArray(row.options) ? row.options : null;
  const li = letterIndex(row.key_letter);
  let mismatch: LoadVerdict["mismatch"] = "none";
  // صف صح/خطأ مش بيحمل حرف خيار: t و f معناهم صح وخطأ، مش الاختيار 20 و6.
  // و`letterIndex` بتحوّل أي حرف لاتيني لرقم أبجدي، فالفحص كان بيطلّع اختلاف
  // وهمي على ٩ صفوف إنجليزي و٣ صفوف «جميع الإجابات صحيحة» (all = 0؟).
  const trueFalse = row.format === "true_false";
  const unmappable = li !== null && options !== null && li >= options.length;
  if (unmappable && !trueFalse) {
    warnings.push(
      `حرف الإجابة (${row.key_letter}) مش بيشاور على أي خيار: الصف عنده ${options.length} خيارات، والحرف بيتحوّل للفهرس ${li}`
    );
  }
  if (!trueFalse && li !== null && !unmappable && options && options.length >= 2) {
    if (row.correct_index === null || row.correct_index === undefined) {
      reasons.push(`حرف الإجابة (${row.key_letter}) موجود ومفيش فهرس اختيار - الصف مش هيقدر يصحح`);
    } else if (row.correct_index !== li) {
      const detail = `حرف الإجابة (${row.key_letter}) بيشاور على الاختيار ${li} والفهرس بيشاور على ${row.correct_index}`;
      if ((row.audit_note ?? "").trim() !== "") {
        mismatch = "documented";
        warnings.push(`${detail} - اختلاف موثّق في audit_note، الصف بيتحمّل`);
      } else {
        mismatch = "silent";
        reasons.push(detail);
      }
    }
  }

  return { hold: reasons.length > 0, reasons, warnings, mismatch };
}
