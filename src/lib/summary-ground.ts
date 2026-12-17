/**
 * التحقق الحتمي من الاقتباسات.
 *
 * النموذج بيقتبس جملة من نص الملف؛ إحنا مش بنثق في الاقتباس، بنروح ندور عليه
 * في النص نفسه. اللي مش موجود بيتشال قبل العرض، ويتعدّ، والصفحة تقول للطالب
 * إن اقتباسات اتشالت. ده أرخص تحقق ممكن، وبدونه الاقتباس بيبقى مصدرًا مزيفًا.
 */

/** توحيد النص للمقارنة: تشكيل، تطويل، همزات، ياء/ألف مقصورة، أرقام عربية، مسافات. */
export function normalizeForMatch(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u200E\u200F\u2066-\u2069\u200B-\u200D\uFEFF]/g, "")
    .replace(/[«»"'`؛،؟.,:;!()\[\]{}<>ـ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** أقل طول مقبول للاقتباس: أقل من كده ممكن يطابق صدفة. */
const MIN_QUOTE_CHARS = 12;

export interface GroundableSection {
  heading: string;
  body: string;
  quote?: string;
  quote_verified?: boolean;
}

export interface GroundableSummary {
  sections?: GroundableSection[];
}

export interface GroundingResult<T extends GroundableSummary> {
  content: T;
  verified: number;
  dropped: number;
}

/**
 * يمرّ على أقسام الملخص:
 * - لو فيه نص مصدر: يقتبس فقط ما وُجد فيه فعلًا، ويعلّم الباقي كمسقوط.
 * - لو مفيش نص مصدر (ملف inline أو معرفة عامة): كل اقتباس بيتشال،
 *   لأن مفيش حاجة نقدر نتحقق منها.
 */
export function groundQuotes<T extends GroundableSummary>(
  content: T,
  sourceText: string | null | undefined
): GroundingResult<T> {
  const sections = content.sections ?? [];
  if (sections.length === 0) return { content, verified: 0, dropped: 0 };

  const source = sourceText?.trim() ? normalizeForMatch(sourceText) : "";
  let verified = 0;
  let dropped = 0;

  const nextSections: GroundableSection[] = sections.map((section) => {
    const quote = (section.quote ?? "").trim();
    if (!quote) return section;

    const normalizedQuote = normalizeForMatch(quote);
    const ok =
      source.length > 0 &&
      normalizedQuote.length >= MIN_QUOTE_CHARS &&
      source.includes(normalizedQuote);

    if (ok) {
      verified += 1;
      return { heading: section.heading, body: section.body, quote, quote_verified: true };
    }

    dropped += 1;
    // الاقتباس غير المتحقق لا يُحفظ أصلًا: الصفحة مش هتعرض مصدرًا مش موجود.
    return { heading: section.heading, body: section.body };
  });

  return {
    content: { ...content, sections: nextSections },
    verified,
    dropped,
  };
}

/* ------------------------------------------------------------------ */
/* القوائم: النقطة اللي مابتضيفش حاجة بتتشال                             */
/* ------------------------------------------------------------------ */

/** مفتاح المقارنة: توحيد الحروف، ثم شيل رموز الرياضة عشان F = m*a وF = m * a واحد. */
function dedupeKey(text: string): string {
  return normalizeForMatch(text)
    .replace(/[=+*/\\|<>^%$#@~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const item of left) if (right.has(item)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

/**
 * التشابه بالكلمات فقط، وبحد عالي.
 *
 * جرّبت مقاطع الحروف كمان، ورفضتها: «السرعة هي المسافة على الزمن» و«العجلة هي
 * تغير السرعة على الزمن» معلومتان مختلفتان، ومقاطع الحروف بتدي بينهم 0.75،
 * يعني كانت هتشيل معلومة صحيحة في صمت. شيل معلومة غلط أسوأ من سيب تكرار،
 * فالمقصود هنا الحذف الآمن فقط: نفس الصياغة تقريبًا، مش نفس المعنى بكلمات تانية.
 * إعادة الصياغة بتتعالج في الطلب نفسه، ومتابعة بالعين على أول توليد حقيقي.
 */
function similarity(a: string, b: string): number {
  return jaccard(new Set(a.split(" ").filter(Boolean)), new Set(b.split(" ").filter(Boolean)));
}

/**
 * يشيل التكرار من قائمة: نفس الجملة مرتين، أو نقطة بتعيد اللي قبلها بكلمات
 * قريبة. النموذج بيحشو القوائم لما المصدر قصير، والقائمة اللي بتكرر نفسها
 * بتعلّم الطالب إن الأداة بتضيّع وقته.
 */
export function dedupeList(items: string[]): string[] {
  const kept: { raw: string; normalized: string }[] = [];
  for (const item of items) {
    const normalized = dedupeKey(item);
    if (!normalized) continue;
    const duplicate = kept.some((existing) => {
      if (existing.normalized === normalized) return true;
      if (
        existing.normalized.includes(normalized) ||
        normalized.includes(existing.normalized)
      ) {
        const shorter = Math.min(existing.normalized.length, normalized.length);
        const longer = Math.max(existing.normalized.length, normalized.length);
        if (shorter / longer >= 0.75) return true;
      }
      return similarity(existing.normalized, normalized) >= 0.9;
    });
    if (!duplicate) kept.push({ raw: item, normalized });
  }
  return kept.map((entry) => entry.raw);
}

export interface DedupableSummary {
  key_points?: string[];
  formulas?: string[];
  mistakes?: string[];
  exam_tips?: string[];
  teaching_plan?: string[];
  marking_notes?: string[];
}

/** نفس القاعدة على كل قائمة في الصفحة، لا على أهم النقاط وحدها. */
export function dedupeSummaryLists<T extends DedupableSummary>(content: T): T {
  return {
    ...content,
    key_points: dedupeList(content.key_points ?? []),
    formulas: dedupeList(content.formulas ?? []),
    mistakes: dedupeList(content.mistakes ?? []),
    exam_tips: dedupeList(content.exam_tips ?? []),
    teaching_plan: dedupeList(content.teaching_plan ?? []),
    marking_notes: dedupeList(content.marking_notes ?? []),
  };
}
