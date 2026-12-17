import { Send } from "lucide-react";

/**
 * شريط قناة التليجرام: ثابت في أول كل صفحة، مش بيتقفل، ومش بيتطبع.
 * القناة هي مكان التحديثات، فالوصول ليها لازم يبقى أسهل من أي حاجة تانية.
 */
export const TELEGRAM_CHANNEL = "https://t.me/nazemlyos";

export default function TelegramBanner() {
  return (
    <a
      href={TELEGRAM_CHANNEL}
      target="_blank"
      rel="noopener noreferrer"
      className="no-print flex w-full items-center justify-center gap-2 bg-sky-600 px-4 py-2 text-center text-xs font-bold text-white transition-colors hover:bg-sky-700 sm:text-sm"
    >
      <Send size={15} aria-hidden="true" />
      <span>كل تحديثات المنصة على قناة التليجرام</span>
      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-extrabold">انضم</span>
    </a>
  );
}
