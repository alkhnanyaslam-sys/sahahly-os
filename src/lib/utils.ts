import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * اتفاق الأرقام في كل الواجهة — مكان واحد، والقاعدة سارية على كل شاشة:
 *
 *  - كل رقم في الواجهة يُكتب بأرقام لاتينية (0-9): العدّادات، الدرجات،
 *    النسب، التواريخ، أرقام الأسئلة، المبالغ.
 *  - النص عربي كما هو؛ الأرقام وحدها لاتينية.
 *  - السبب: المعادلات تُقرأ من اليسار لليمين، والصفر العربي-الهندي (0) يُقرأ
 *    كنقطة، والنسبة «90%» تُقرأ رقمًا لا علامةً معلّقة.
 *  - لا نخلط نظامين في شاشة واحدة، ولا نضع علامة النسبة العربية (٪) بعد
 *    أرقام لاتينية.
 *
 * الدالة باقية باسمها لأنها تُستدعى في مواضع كثيرة، لكنها لم تعد تحوّل شيئًا.
 * @deprecated استخدم القيمة كما هي أو formatNumber.
 */
export function toArabicDigits(value: string | number): string {
  return String(value);
}

/**
 * نسبة مئوية بالعربية: رقم عربي-هندي وعلامة النسبة العربية (٪) معًا.
 * استخدام علامة % اللاتينية داخل نص عربي يقلب الترتيب ويضع علامة غريبة،
 * فكل نسبة في الواجهة تمر من هنا.
 */
export function formatPercentAr(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${Math.round(value)}%`;
}

/**
 * تنسيق مبلغ مالي بالجنيه المصري.
 */
export function formatEGP(amount: number): string {
  // الرقم وبعده مسافة ثم الوحدة: صيغة العملة الجاهزة في Intl بتحط مسافة غير فاصلة
  // ضيقة جدًا، فالمبلغ كان بيطلع ملزوق في «ج.م.». بنبنيها هنا عشان المسافة تبان.
  const value = new Intl.NumberFormat(LATIN_NUMBERS, {
    maximumFractionDigits: 0,
  }).format(amount);
  return `\u200f${value}\u00a0\u2009ج.م.\u200f`;
}

/**
 * تنسيق تاريخ بالعربية (مثال: 20 نوفمبر 2026).
 */
export function formatDateAr(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(LATIN_NUMBERS, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Africa/Cairo",
  }).format(d);
}

/**
 * تنسيق تاريخ ووقت بالعربية.
 */
export function formatDateTimeAr(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(LATIN_NUMBERS, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(d);
}

/**
 * الشهر الحالي بصيغة YYYY-MM بتوقيت القاهرة (يُستخدم في جدول payments).
 */
export function currentMonthKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Africa/Cairo",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return `${year}-${month}`;
}

/**
 * تاريخ اليوم بصيغة YYYY-MM-DD بتوقيت القاهرة (يُستخدم في session_date).
 */
export function todayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(date);
}

/* ------------------------------------------------------------------ */
/* تنسيق موحّد للأرقام والتواريخ — تُستخدم في كل الشاشات                */
/* ------------------------------------------------------------------ */

const AR_LOCALE = "ar-EG";
/** نفس اللغة، لكن الأرقام لاتينية — اتفاق الواجهة كلها. */
const LATIN_NUMBERS = "ar-EG-u-nu-latn";
const CAIRO_TIME_ZONE = "Africa/Cairo";

/**
 * أي عدد يظهر في الواجهة: فواصل آلاف وأرقام عربية.
 * formatNumber(1250) -> 1٬250
 */
export function formatNumber(
  value: number,
  options?: { maximumFractionDigits?: number }
): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(LATIN_NUMBERS, {
    maximumFractionDigits: options?.maximumFractionDigits ?? 0,
  }).format(value);
}

/** نسبة مئوية جاهزة للعرض: 50 -> 50٪ */
export function formatPercentValue(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `${formatNumber(value, { maximumFractionDigits: 1 })}%`;
}

/** درجة أو متوسط: خانة عشرية واحدة عند الحاجة، وشرطة عند غياب القيمة. */
export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return formatNumber(value, { maximumFractionDigits: 1 });
}

/** مفتاح شهر YYYY-MM إلى اسم الشهر: 2026-12 -> ديسمبر 2026 */
export function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  // الشهر ثم السنة صراحةً: التنسيق الافتراضي قد يقلب الترتيب حسب المتصفح.
  const monthName = new Intl.DateTimeFormat(LATIN_NUMBERS, {
    month: "long",
    timeZone: "UTC",
  }).format(date);
  const year = new Intl.DateTimeFormat(LATIN_NUMBERS, {
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
  return `${monthName} ${year}`;
}

/** تاريخ قصير: 20 ديسمبر */
export function formatShortDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(LATIN_NUMBERS, {
    day: "numeric",
    month: "short",
    timeZone: CAIRO_TIME_ZONE,
  }).format(d);
}

/**
 * تنظيف رقم هاتف مصري وتحويله لصيغة دولية بدون علامة + (مثال: 201012345678).
 * يعيد null إذا كان الرقم غير صالح.
 */
export function normalizeEgyptPhone(input: string): string | null {
  const digits = input
    .replace(/[٠-٩۰-۹]/g, (ch) => {
      const code = ch.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replace(/[^\d]/g, "");
  if (/^201[0125]\d{8}$/.test(digits)) return digits;
  if (/^01[0125]\d{8}$/.test(digits)) return `2${digits}`;
  if (/^1[0125]\d{8}$/.test(digits)) return `20${digits}`;
  return null;
}

/**
 * نسبة مئوية آمنة (تتجنب القسمة على صفر).
 */
export function percent(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

/**
 * تقسيم مصفوفة إلى دفعات بحجم ثابت.
 */
export function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
    }

/* ------------------------------------------------------------------ */
/* أسماء المواد بالعربية                                                */
/* ------------------------------------------------------------------ */

/** أسماء المواد كما تصل من قاعدة البيانات أو من إدخال الطالب، بالعربية دائمًا. */
const SUBJECT_AR: Record<string, string> = {
  physics: "فيزياء",
  math: "الرياضيات",
  mathematics: "الرياضيات",
  maths: "الرياضيات",
  chemistry: "كيمياء",
  biology: "أحياء",
  science: "علوم",
  english: "إنجليزي",
  arabic: "عربي",
  "social studies": "دراسات",
  history: "تاريخ",
  geography: "جغرافيا",
  philosophy: "فلسفة",
  geology: "جيولوجيا",
};

export function subjectLabel(name: string | null | undefined): string {
  const raw = (name ?? "").trim();
  if (!raw) return "";
  const mapped = SUBJECT_AR[raw.toLowerCase()];
  return mapped ?? raw;
}

/**
 * جملة عدد بالعربي الصحيح في كل المدى: 1 مفرد، 2 مثنى، 3-10 جمع، 11+ تمييز مفرد.
 * {n} في القوالب بيتحوّل للرقم. كل عدّاد في الواجهة يمرّ من هنا.
 */
export interface CountWords {
  none: string;
  one: string;
  two: string;
  few: string;
  many: string;
}

export function countSentence(count: number, words: CountWords): string {
  if (count <= 0) return words.none;
  if (count === 1) return words.one;
  if (count === 2) return words.two;
  if (count <= 10) return words.few.replace("{n}", String(count));
  return words.many.replace("{n}", String(count));
}

/**
 * جملة عدد الأسئلة المستحقة للمراجعة، صحيحة في كل المدى:
 * 1 → «عندك سؤال واحد محتاج مراجعة»، 2 → «سؤالين محتاجين»،
 * 3..10 → «5 أسئلة محتاجة»، 11+ → «11 سؤالًا محتاجًا».
 */
export function dueReviewSentence(count: number): string {
  return countSentence(count, {
    none: "مفيش أسئلة مستحقة للمراجعة",
    one: "عندك سؤال واحد محتاج مراجعة",
    two: "عندك سؤالين محتاجين مراجعة",
    few: "عندك {n} أسئلة محتاجة مراجعة",
    many: "عندك {n} سؤالًا محتاجًا للمراجعة",
  });
}
