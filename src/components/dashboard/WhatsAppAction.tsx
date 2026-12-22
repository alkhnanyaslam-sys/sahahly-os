import { MessageCircle } from "lucide-react";
import { whatsappUrl } from "@/lib/whatsapp-link";

/**
 * إجراء واتساب واحد: رابط جاهز لو الرقم صالح، وزر معطّل بسبب واضح لو مش صالح.
 * مفيش أي إرسال من الموقع: الرابط بيفتح واتساب على نص مكتوب.
 */
export default function WhatsAppAction({
  phone,
  message,
  label = "واتساب",
  reason = "مفيش رقم واتساب صالح لولي الأمر",
  compact = false,
  onClick,
}: {
  phone: string | null | undefined;
  message: string;
  label?: string;
  reason?: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const href = whatsappUrl(phone, message);

  if (!href) {
    return (
      <span
        className="inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-control border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-muted opacity-60"
        title={reason}
        aria-disabled="true"
      >
        <MessageCircle size={14} aria-hidden="true" />
        {label}
      </span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={
        compact
          ? "inline-flex min-h-11 items-center gap-1.5 rounded-control border border-success-100 bg-success-50 px-2.5 py-1.5 text-xs font-semibold text-success-700 hover:bg-success-100"
          : "inline-flex min-h-11 items-center gap-1.5 rounded-control border border-success-100 bg-success-50 px-3 py-2 text-sm font-semibold text-success-700 hover:bg-success-100"
      }
    >
      <MessageCircle size={compact ? 14 : 16} aria-hidden="true" />
      {label}
    </a>
  );
}
