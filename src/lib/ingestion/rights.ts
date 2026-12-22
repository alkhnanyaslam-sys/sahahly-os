/**
 * تصنيف حقوق المصدر قبل أي استخراج أو نشر.
 *
 * متسق مع src/lib/books-gate.ts وsrc/lib/source-books.ts: الكتب التجارية
 * مش للعامة، ومطابقة الإجابة لا تمنح حق إعادة النشر. فالتصنيف هنا
 * متحفظ بالتصميم — اللي مش مثبت إنه رسمي/داخلي/مرخّص موثّق بيتحجز
 * NEEDS_REVIEW: لا استخراج بغرض النشر ولا خدمة، لحد ما صاحب المشروع
 * يوثّق الترخيص أو يغيّر التصنيف يدويًا.
 *
 * "licensed" لا تُمنح بالتخمين من الاسم: لازم توثيق صريح، يا إما
 * hint جاي من صاحب المشروع، يا إما اسم المصدر موجود في
 * INGESTION_LICENSED_SOURCES (قائمة مفصولة بفواصل في البيئة).
 */
import type { IngestionFileStatus, RightsStatus } from "./types";

export interface RightsClassification {
  rightsStatus: RightsStatus;
  /** هل يجوز استخراج أسئلته وخدمتها للطلاب/المدرسين؟ */
  servable: boolean;
  /** الحالة الابتدائية للملف عند اكتشافه. */
  initialStatus: Extract<IngestionFileStatus, "QUEUED" | "NEEDS_REVIEW">;
  reason: string;
}

export interface ClassifyInput {
  name: string;
  /** أسماء المجلدات الأب في Drive إن توفرت (بتساعد التصنيف). */
  parentNames?: string[];
  /** تصنيف صريح موثّق من صاحب المشروع — يتجاوز التخمين من الاسم. */
  hint?: RightsStatus;
}

const OFFICIAL_PATTERNS: RegExp[] = [
  /وزارة\s*التربية/,
  /امتحان(?:ات)?\s+(?:الوزارة|رسمي|الثانوية\s*العامة)/,
  /نموذج\s*إجابة\s*(?:رسمي|الوزارة)/,
  /أسئلة\s*السنوات\s*السابقة/,
  /\bministry\b/i,
  /\bofficial\b/i,
  /\bmoe\b/i,
];

const INTERNAL_PATTERNS: RegExp[] = [
  /داخلي/,
  /\binternal\b/i,
  /nazemly/i,
  /نظملي|نظّملي/,
];

// ناشرون/سلاسل تجارية معروفة في سوق الثانوية العامة. وجودها = تجاري
// غير موثّق لحد إثبات ترخيص، مش العكس.
const COMMERCIAL_PATTERNS: RegExp[] = [
  /المعاصر/,
  /كتاب\s*الامتحان|الامتحان\s+في\s/,
  /التفوق/,
  /الأضواء|الاضواء/,
  /الشاطر/,
  /نيوتن/,
  /الوسام/,
  /الموسوعة/,
  /البيان/,
  /المرجع/,
  /الأستاذ|الاستاذ/,
  /الخبير/,
  /المثالي/,
  /العمالقة/,
  /الإبداع|الابداع/,
  /البرهان/,
  /المحترف/,
];

function licensedSourcesFromEnv(): string[] {
  return (process.env.INGESTION_LICENSED_SOURCES ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

function result(rightsStatus: RightsStatus, reason: string): RightsClassification {
  const servable =
    rightsStatus === "official" || rightsStatus === "internal" || rightsStatus === "licensed";
  return {
    rightsStatus,
    servable,
    initialStatus: servable ? "QUEUED" : "NEEDS_REVIEW",
    reason,
  };
}

/** يصنّف مصدر ملف من اسمه ومجلداته، أو من hint موثّق لو موجود. */
export function classifySource(input: ClassifyInput): RightsClassification {
  if (input.hint) {
    return result(input.hint, `تصنيف صريح موثّق من صاحب المشروع: ${input.hint}`);
  }

  const haystack = [input.name, ...(input.parentNames ?? [])].join(" / ");
  const lower = haystack.toLowerCase();

  // الترخيص الموثّق أولًا: قائمة صريحة في البيئة، مش تخمين.
  for (const licensed of licensedSourcesFromEnv()) {
    if (lower.includes(licensed)) {
      return result("licensed", `مصدر مرخّص موثّق في INGESTION_LICENSED_SOURCES: ${licensed}`);
    }
  }

  if (OFFICIAL_PATTERNS.some((pattern) => pattern.test(haystack))) {
    return result("official", "يبدو مصدرًا رسميًا/وزاريًا من الاسم أو المجلد.");
  }
  if (INTERNAL_PATTERNS.some((pattern) => pattern.test(haystack))) {
    return result("internal", "مادة داخلية للمشروع من الاسم أو المجلد.");
  }
  if (COMMERCIAL_PATTERNS.some((pattern) => pattern.test(haystack))) {
    return result(
      "commercial_unverified",
      "كتاب/سلسلة تجارية من غير توثيق ترخيص: محجوز عن الخدمة ولا استخراج للنشر."
    );
  }
  return result("unknown", "المصدر مش معروف: محجوز NEEDS_REVIEW لحد التصنيف اليدوي.");
}

/** هل الحالة دي تسمح بالاستخراج بغرض النشر والخدمة؟ */
export function isServable(rightsStatus: RightsStatus): boolean {
  return rightsStatus === "official" || rightsStatus === "internal" || rightsStatus === "licensed";
}
