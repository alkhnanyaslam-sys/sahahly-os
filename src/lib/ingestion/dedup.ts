import { createHash } from "node:crypto";

/**
 * منع التكرار في خط إدخال الأسئلة: تطبيع نصي + بصمة SHA-256.
 *
 * القاعدة الحاكمة: اختلاف الأرقام = سؤال مختلف. سؤال فيزياء بسرعة 10 مش هو
 * نفسه بسرعة 20، فالأرقام جزء من البصمة ومش بتتشال في التطبيع. اللي بيتنضّف
 * هو الشكل بس: تشكيل، همزات، أرقام عربية/هندية بتتوحّد لاتينية (٥ = 5)،
 * مسافات وترقيم وترتيب حروف الاختيارات.
 *
 * دوال نقية كلها، مفيش قاعدة بيانات ولا شبكة. التخزين والربط مسؤولية
 * pipeline/store.
 *
 * عقد الدمج (وكيل types/store): البصمة دي مرشّحة لعمود question_hash في
 * question_bank — لكن البنك الحالي بيحسبها sha256(question.trim()) في
 * question-bank.ts. التبديل قرار دمج، مش قرار الملف ده: لحد ما يحصل،
 * pipeline بيخزّن البصمة في staging ويربط بيها، ومبيكتبش فوق بصمات البنك.
 */

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩"; // U+0660..U+0669
const EXTENDED_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹"; // U+06F0..U+06F9 (فارسي/أردي)

/** توحيد الأرقام العربية والهندية إلى لاتينية، من غير ما نغيّر القيمة. */
export function normalizeDigits(input: string): string {
  return (input ?? "").replace(/[٠-٩۰-۹]/g, (ch) => {
    const a = ARABIC_INDIC.indexOf(ch);
    if (a >= 0) return String(a);
    const b = EXTENDED_ARABIC_INDIC.indexOf(ch);
    return b >= 0 ? String(b) : ch;
  });
}

/**
 * تطبيع نص سؤال أو اختيار للمقارنة والبصمة.
 * - إزالة التشكيل والتطويل وعلامات الاتجاه الخفية.
 * - توحيد الهمزات والألفات (أ إ آ ٱ -> ا، ؤ -> و، ئ -> ي) والتاء المربوطة
 *   والألف المقصورة، لأن نفس السؤال بيتنسخ من مصادر بتختلف في الرسم.
 * - أرقام موحّدة، فاصلة عشرية عربية (٫) لنقطة، وفاصل آلاف (٬) يتشال.
 * - ترقيم ومسافات بتتضغط، وحروف لاتينية صغيرة.
 * الأرقام والوحدات والرموز الرياضية بتفضل: هي اللي بتفرّق سؤال عن سؤال.
 */
export function normalizeText(input: string): string {
  let s = normalizeDigits(input ?? "");
  s = s.normalize("NFKC");
  // علامات اتجاه وعرض خفية بتتسرب من نسخ PDF.
  s = s.replace(/[‎‏‪-‮⁦-⁩﻿]/g, "");
  // تشكيل (فتحة..سكون، شدة، تنوين، ألف خنجرية) وتطويل.
  s = s.replace(/[ً-ٰٟـ]/g, "");
  // فاصلة عشرية وفاصل آلاف عربي.
  s = s.replace(/٫/g, ".").replace(/٬/g, "");
  // همزات وألفات.
  s = s
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
  s = s.toLowerCase();
  // ترقيم لا يحمل معنى في المقارنة. النقطة العشرية والشرطة السالبة والأس
  // والكسور بتفضل عشان الأرقام ما تتساواش وهي مختلفة.
  s = s.replace(/[،؛؟?!«»"“”‘’'()\[\]{}<>|\\/@#%&*_+=~^:;,.…·•\-–—]/g, (ch, offset, whole) => {
    // نقطة بين رقمين = عشرية، تفضل. شرطة قبل رقم = سالب، تفضل.
    if (ch === "." && /\d/.test(whole[offset - 1] ?? "") && /\d/.test(whole[offset + 1] ?? "")) return ".";
    if ((ch === "-" || ch === "–" || ch === "—") && /\d/.test(whole[offset + 1] ?? "")) return "-";
    return " ";
  });
  return s.replace(/\s+/g, " ").trim();
}

/** الأرقام اللي في النص بعد التوحيد، بالترتيب. جزء صريح من البصمة. */
export function extractNumbers(input: string): string[] {
  const s = normalizeDigits(input ?? "").replace(/٫/g, ".");
  return s.match(/-?\d+(?:\.\d+)?/g) ?? [];
}

export interface FingerprintInput {
  question: string;
  options?: string[] | null;
  /** نوع السؤال إن عُرف: نفس النص كـMCQ وكـمقالي مش نفس الصف. */
  type?: string | null;
  /** مرجع شكل/قطعة مربوط: سؤال بصورة مش هو نفسه من غيرها. */
  figureRef?: string | null;
  passageRef?: string | null;
}

/**
 * بصمة السؤال: نص مطبّع + اختيارات مطبّعة مرتّبة (ترتيب الاختيارات بيختلف
 * بين المصادر ومش بيغيّر السؤال) + الأرقام صريحة + النوع ومراجع الشكل/القطعة.
 */
export function questionFingerprint(input: FingerprintInput): string {
  const options = (input.options ?? [])
    .map((o) => normalizeText(o))
    .filter(Boolean)
    .sort();
  const payload = [
    "v1",
    normalizeText(input.question),
    options.join("\u0001"),
    extractNumbers(input.question).join(","),
    (input.type ?? "").trim().toLowerCase(),
    (input.figureRef ?? "").trim(),
    (input.passageRef ?? "").trim(),
  ].join("\u0002");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/** هل السؤالان نفس السؤال؟ مقارنة بصمة، مش تشابه تقريبي. */
export function isSameQuestion(a: FingerprintInput, b: FingerprintInput): boolean {
  return questionFingerprint(a) === questionFingerprint(b);
}

/**
 * تجميع قائمة أسئلة حسب البصمة: أول ظهور هو الأصل، والباقي مكرراته.
 * بيرجع خريطة بصمة -> فهارس، عشان pipeline يربط المكرر بمصدر جديد بدل
 * ما يدخّله صف تاني.
 */
export function groupDuplicates<T extends FingerprintInput>(
  items: T[]
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  items.forEach((item, index) => {
    const fp = questionFingerprint(item);
    const list = groups.get(fp);
    if (list) list.push(index);
    else groups.set(fp, [index]);
  });
  return groups;
}
