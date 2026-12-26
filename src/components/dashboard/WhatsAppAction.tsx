import DemoIcon from "@/components/dashboard/DemoIcon";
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
        className="inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] px-2.5 py-1.5 text-xs font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] opacity-60"
        title={reason}
        aria-disabled="true"
      >
        <DemoIcon name="message" size={14} aria-hidden="true" />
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
          ? "inline-flex min-h-11 items-center gap-1.5 rounded-[12px] bg-[light-dark(#e3f6f1,#0d2f2a)] px-2.5 py-1.5 text-xs font-extrabold text-[light-dark(#06705e,#5eead4)] transition-colors hover:bg-[#0a8a74] hover:text-white"
          : "nz-btn nz-teal nz-sm min-h-11 px-3.5 py-2 text-sm"
      }
    >
      <DemoIcon name="message" size={compact ? 14 : 16} aria-hidden="true" />
      {label}
    </a>
  );
}
