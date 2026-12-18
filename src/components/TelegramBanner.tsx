import { Send } from "lucide-react";

/**
 * شريط قناة التليجرام: ثابت في أول كل صفحة، مش بيتقفل، ومش بيتطبع.
 * القناة هي مكان التحديثات، فالوصول ليها لازم يبقى أسهل من أي حاجة تانية.
 *
 * ملاحظة تنسيق: زرار «انضم» لازم يفضل كامل جوه الشريط في RTL، والجملة
 * لازم تتقري كاملة على الشاشات الكبيرة. عشان كده:
 * - الزرار shrink-0 وحشوته px-3 py-1 عشان الحروف متلمسش حدوده.
 * - الجملة بخانتها الطبيعية (whitespace-nowrap) من غير truncate، فمفيش
 *   نقط بتقطعها وهي فيه مكان.
 * - على الموبايل بنقصّر النص نفسه (نسخة قصيرة) بدل ما نقصّه بنقط.
 */
export const TELEGRAM_CHANNEL = "https://t.me/nazemlyos";

export default function TelegramBanner() {
  return (
    <a
      href={TELEGRAM_CHANNEL}
      target="_blank"
      rel="noopener noreferrer"
      className="no-print flex w-full items-center justify-center gap-2 bg-sky-600 px-3 py-2 text-center text-[11px] font-bold text-white transition-colors hover:bg-sky-700 sm:px-4 sm:text-sm"
    >
      <Send size={15} aria-hidden="true" className="shrink-0" />
      <span className="hidden whitespace-nowrap sm:inline">كل تحديثات المنصة على قناة التليجرام</span>
      <span className="whitespace-nowrap sm:hidden">قناة التليجرام</span>
      <span className="shrink-0 whitespace-nowrap rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold leading-none">
        انضم
      </span>
    </a>
  );
}
