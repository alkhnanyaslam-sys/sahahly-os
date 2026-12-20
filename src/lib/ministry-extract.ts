/**
 * تجهيز نص وزارة للاستخراج: إصلاح، ثم تصنيف، وبعد كده قرار المسار.
 *
 * القاعدة اللي اتثبتت بالتجربة على ملف حقيقي: الإصلاح مش تصريح دخول.
 * في ملف بنك الفيزياء، repairAlefOrder عمل 125 استبدال وخلّى needsAlefRepair
 * ترجع false — وبعدها لسه أشهر كلمة في الورقة مكسورة: «العالقة» 39 مرة
 * بدل «العلاقة»، لأن كسر لام-ألف مشكلة تانية خالص.
 *
 * يعني: ملف يعدّي الإصلاح مش معناه إنه صالح للاستخراج. الترتيب هو الحكم:
 *   ١) إصلاح (استبدالات معدودة، متسجلة).
 *   ٢) تصنيف على النص المصلَّح.
 *   ٣) القرار من التصنيف — مش من الإصلاح.
 * لو التصنيف قال needs_vision، الملف يروح للمسار البصري حتى لو الإصلاح
 * نجح تمامًا. والإصلاح عمره ما بيرقّي ملف لبند «جاهز».
 *
 * ملحوظة مهمة: مفيش قاعدة استبدال لكسر لام-ألف. «العال» مش شكل مكسور لكلمة
 * عامة، هو مكسور في كلمات بعينها (العلاقة، العلاقات)، فاستبداله على العموم
 * بيخرّب كلمات سليمة في باقي الملفات.
 */

import { repairAlefOrder, needsAlefRepair, classifyTextQuality } from "@/lib/arabic-repair";

export type ExtractionRoute = "text" | "vision" | "skip";

export interface PreparedText {
  /** النص الخام كما خرج من الملف. */
  raw: string;
  /** بعد إصلاح أثر الألف. */
  repaired: string;
  /** عدّاد كل قاعدة إصلاح. */
  repairCounts: Record<string, number>;
  /** هل الملف كان محتاج إصلاح قبل ما نلمسه. */
  neededRepair: boolean;
  /** حكم المصنّف على النص المصلَّح. */
  verdict: "text_ok" | "needs_vision" | "empty";
  arabicRatio: number;
  shortTokens: number;
  route: ExtractionRoute;
  /** جملة واحدة تتسجل على الصف وتشرح القرار. */
  note: string;
}

export function prepareForExtraction(raw: string): PreparedText {
  const neededRepair = needsAlefRepair(raw);
  const repair = repairAlefOrder(raw);
  // التصنيف بيتعمل على النص المصلَّح، والقرار بيطلع منه هو — مش من الإصلاح.
  const quality = classifyTextQuality(repair.text);

  let route: ExtractionRoute;
  let note: string;

  if (quality.verdict === "empty") {
    route = "skip";
    note = "النص فاضي أو أقصر من إنه يتستخرج منه.";
  } else if (quality.verdict === "needs_vision") {
    route = "vision";
    note =
      "النص تالف بعد الإصلاح (نسبة عربي " +
      quality.arabicRatio.toFixed(2) +
      "، " +
      quality.shortTokens +
      " كلمة من حرف واحد) — المسار البصري." +
      (repair.total > 0 ? ` الإصلاح عمل ${repair.total} استبدال وماكانش كفاية.` : "");
  } else {
    route = "text";
    note =
      repair.total > 0
        ? `اتصلح ${repair.total} استبدال، والنص بعد الإصلاح سليم للاستخراج.`
        : "النص سليم من الأول، مفيش إصلاح.";
  }

  return {
    raw,
    repaired: repair.text,
    repairCounts: repair.counts,
    neededRepair,
    verdict: quality.verdict,
    arabicRatio: quality.arabicRatio,
    shortTokens: quality.shortTokens,
    route,
    note,
  };
}
