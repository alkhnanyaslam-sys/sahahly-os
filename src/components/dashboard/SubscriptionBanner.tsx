import { MessageCircle } from "lucide-react";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";

/**
 * بانر ثابت يظهر لما التجربة تخلص أو الاشتراك ينتهي: بيقول السعر الحالي
 * وبيفتح واتساب برسالة فيها اسم الحساب ونوعه وحالته. مفيش دفع على الموقع.
 */
export default function SubscriptionBanner({
  kind,
  name,
  state,
}: {
  kind: "teacher" | "student";
  name: string;
  state: string;
}) {
  const sentence = priceSentence(kind, null);
  const href = activationHref({ kind, name, state, priceSentence: sentence });

  return (
    <div className="no-print border-b border-line bg-[var(--warning-soft)]">
      <div className="mx-auto flex w-full max-w-[88rem] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <p className="text-sm font-extrabold text-[var(--warning)]">
          {state}. حسابك شغال للقراءة بس، والمولّدات والرفع اتقفلوا لحد ما تجدّد.
          <span className="mt-0.5 block text-xs font-normal text-ink-soft">{sentence}</span>
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-teal min-h-11 rounded-pill px-4 py-2"
        >
          <MessageCircle size={16} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
      </div>
    </div>
  );
}
