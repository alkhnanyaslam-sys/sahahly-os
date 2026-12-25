/**
 * ساعات دعم نظملي بقرار إسلام (2026-12-25):
 * كل يوم 8 صباحًا–8 مساءً، ما عدا الجمعة 6 مساءً–8 مساءً
 * (بتوقيت القاهرة)، والرد خلال يوم عادة.
 */
export const SUPPORT_HOURS_TEXT =
  "كل يوم من 8 صباحًا لـ8 مساءً، ما عدا الجمعة من 6 مساءً لـ8 مساءً (بتوقيت القاهرة)";
export const SUPPORT_REPLY_TEXT = "بنرد خلال يوم عادة";

/** هل الدعم متاح دلوقتي بتوقيت القاهرة؟ */
export function isSupportOpenNow(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? -1);
  if (!weekday || !Number.isFinite(hour)) return false;
  return weekday === "Fri" ? hour >= 18 && hour < 20 : hour >= 8 && hour < 20;
}
