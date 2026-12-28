import DemoIcon from "@/components/dashboard/DemoIcon";
import { activationHref } from "@/lib/wa-link";


/**
 * بانر ثابت يظهر لما التجربة تخلص أو الاشتراك ينتهي: بيقول السعر الحالي
 * وبيفتح واتساب برسالة فيها اسم الحساب ونوعه وحالته. مفيش دفع على الموقع.
 */
export default function SubscriptionBanner({
  kind,
  name,
  state,
  sentence,
}: {
  kind: "teacher" | "student";
  name: string;
  state: string;
  /** جملة السعر الحية من السيرفر (billing_plans) — لا رقم ثابت هنا. */
  sentence: string;
}) {
  const href = activationHref({ kind, name, state, priceSentence: sentence });

  return (
    <div className="no-print border-b border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fdf3e0,#3a2c10)]">
      <div className="mx-auto flex w-full max-w-[88rem] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <p className="text-sm font-extrabold text-[light-dark(#92600d,#f2c169)]">
          {state}. حسابك شغال للقراءة بس، والمولّدات والرفع اتقفلوا لحد ما تجدّد.
          <span className="mt-0.5 block text-xs font-normal text-[light-dark(#334155,#c3d2ea)]">{sentence}</span>
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="nz-btn nz-teal nz-sm min-h-11 rounded-full px-4 py-2"
        >
          <DemoIcon name="message" size={16} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
      </div>
    </div>
  );
}
