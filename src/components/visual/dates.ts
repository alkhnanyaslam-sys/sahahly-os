/**
 * مفاتيح أيام بتوقيت القاهرة (YYYY-MM-DD) وحسابات تقويمية عليها.
 * الأسبوع يبدأ السبت (0) زي المدرسة في مصر وزي جدول المجموعات/الدروس
 * المخزّن في قاعدة البيانات.
 */

export function cairoDayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(date);
}

/** مفتاح يوم من طابع زمني ISO بتوقيت القاهرة. */
export function cairoKeyOf(iso: string): string {
  return cairoDayKey(new Date(iso));
}

function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysKey(key: string, days: number): string {
  const date = parseKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return toKey(date);
}

/** السبت = 0 … الجمعة = 6. */
export function saturdayIndex(key: string): number {
  return (parseKey(key).getUTCDay() + 1) % 7;
}

export const WEEKDAY_LABELS = ["السبت", "الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة"];

export function dayLabelAr(key: string): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(parseKey(key));
}

export function monthLabelAr(year: number, month: number): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}
