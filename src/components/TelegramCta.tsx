import { Send } from "lucide-react";
import { TELEGRAM_CHANNEL_URL, telegramReady } from "@/lib/telegram";

/**
 * زر قناة تيليجرام، بجوار زر واتساب في نفس المكان.
 * لو الرابط لم يصل بعد: زر باهت معطّل، لا رابط مخترع ولا زر يشير إلى لا شيء.
 */
export default function TelegramCta({ variant = "inline" }: { variant?: "inline" | "strip" }) {
  const ready = telegramReady();
  const label = "قناة نظملي على تيليجرام — كل التحديثات هناك";

  if (!ready) {
    return (
      <span
        aria-disabled="true"
        title="قريبًا"
        className={
          variant === "strip"
            ? "tap cursor-default gap-2 rounded-pill border border-line bg-surface-muted px-4 py-2 text-sm font-semibold text-ink-muted opacity-70"
            : "tap cursor-default gap-1.5 text-sm font-semibold text-ink-muted opacity-70"
        }
      >
        <Send size={16} aria-hidden="true" />
        {variant === "strip" ? `${label} — قريبًا` : "تيليجرام — قريبًا"}
      </span>
    );
  }

  return (
    <a
      href={TELEGRAM_CHANNEL_URL!}
      target="_blank"
      rel="noreferrer"
      className={
        variant === "strip"
          ? "tap gap-2 rounded-pill border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-800"
          : "tap gap-1.5 text-sm font-semibold text-sky-700"
      }
    >
      <Send size={16} aria-hidden="true" />
      {variant === "strip" ? label : "تيليجرام"}
    </a>
  );
}
