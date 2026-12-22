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
            ? "inline-flex min-h-11 cursor-default items-center gap-2 rounded-control border border-line bg-surface-muted px-4 py-2 text-sm font-semibold text-ink-muted opacity-70"
            : "inline-flex min-h-11 cursor-default items-center gap-1.5 text-sm font-semibold text-ink-muted opacity-70"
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
          ? "inline-flex min-h-11 items-center gap-2 rounded-control border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-800 transition-colors hover:border-sky-300 hover:bg-sky-100"
          : "inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-sky-700 underline-offset-4 hover:underline"
      }
    >
      <Send size={16} aria-hidden="true" />
      {variant === "strip" ? label : "تيليجرام"}
    </a>
  );
}
