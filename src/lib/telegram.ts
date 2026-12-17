/**
 * قناة تيليجرام «نظملي».
 *
 * رابط عادي (t.me) لا مخطط tg:// — الأخير يفشل بصمت على جهاز بلا تطبيق تيليجرام.
 * لا بوت ولا توكن ولا أي نداء من السيرفر: الزر يفتح القناة فقط.
 */
export const TELEGRAM_CHANNEL_URL: string | null = "https://t.me/nazemlyos";

export function telegramReady(): boolean {
  return typeof TELEGRAM_CHANNEL_URL === "string" && TELEGRAM_CHANNEL_URL.length > 0;
}
