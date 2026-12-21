import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, TimerOff } from "lucide-react";
import { getAuthContext } from "@/lib/auth";
import { activationHref } from "@/lib/wa-link";
import { EXTRA_PAPERS, TEACHER_TIERS, egp, priceSentence, tierPriceLabel } from "@/lib/pricing";

export const metadata: Metadata = { title: "الاشتراك", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * صفحة الاشتراك الواحدة: بتظهر لما التجربة أو الاشتراك يخلص.
 * بتقول الحالة والسعر الحالي، وبيفتح واتساب برسالة فيها اسم الحساب.
 * مفيش بوابة دفع على الموقع.
 */
export default async function SubscriptionPage() {
  const auth = await getAuthContext();
  const name = auth?.name ?? "حسابي";
  const state = auth?.trialEnded ? "فترة التجربة خلصت" : "الاشتراك انتهى";
  const sentence = priceSentence("teacher", null);
  const href = activationHref({ kind: "teacher", name, state, priceSentence: sentence });

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-muted px-4">
      <section className="card w-full max-w-xl px-6 py-10 text-center">
        <TimerOff size={30} className="mx-auto text-warning-600" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">اشتراكك محتاج تجديد</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          {state}. عشان تكمّل شغلك على المنصة — الطلاب، الحضور، التصحيح، المولّدات — جدّد الاشتراك.
          الاشتراك بيتفق عليه على واتساب، ومفيش دفع على الموقع.
        </p>
        <div className="mt-5 space-y-2 text-right">
          {TEACHER_TIERS.map((tier) => (
            <div
              key={tier.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-line px-4 py-3"
            >
              <span className="text-sm font-bold text-ink">{tier.name}</span>
              <span className="text-sm font-bold text-ink">
                {tierPriceLabel(tier)}
                {!tier.onRequest && tier.yearly ? (
                  <span className="font-normal text-ink-muted"> · أو {egp(tier.yearly)} جنيه سنويًا</span>
                ) : !tier.onRequest && tier.note ? (
                  <span className="font-normal text-ink-muted"> · {tier.note}</span>
                ) : null}
              </span>
            </div>
          ))}
          <p className="text-xs leading-6 text-ink-muted">
            أوراق تصحيح زيادة: {EXTRA_PAPERS.papers} ورقة بـ{EXTRA_PAPERS.price} جنيه.
          </p>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-pill bg-whatsapp px-6 py-3 text-sm font-bold text-white shadow-pop hover:bg-whatsapp-hover"
        >
          <MessageCircle size={18} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
        <p className="mt-5 text-xs text-ink-muted">
          <Link href="/dashboard/settings" className="font-semibold hover:text-sky-700">
            إعدادات الحساب
          </Link>
          {" · "}
          <Link href="/" className="font-semibold hover:text-sky-700">
            الصفحة الرئيسية
          </Link>
        </p>
      </section>
    </main>
  );
}
