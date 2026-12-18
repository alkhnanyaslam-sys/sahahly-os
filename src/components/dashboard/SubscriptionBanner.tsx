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
    <div className="no-print border-b border-warning-100 bg-warning-50">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <p className="text-sm font-semibold text-warning-700">
          {state}. حسابك شغال للقراءة بس، والمولّدات والرفع اتقفلوا لحد ما تجدّد.
          <span className="mt-0.5 block text-xs font-normal text-ink-soft">{sentence}</span>
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-whatsapp px-4 py-2 text-sm font-bold text-white shadow-pop hover:bg-whatsapp-hover"
        >
          <MessageCircle size={16} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
      </div>
    </div>
  );
}
