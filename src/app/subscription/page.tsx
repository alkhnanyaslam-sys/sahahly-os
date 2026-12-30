import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { activationHref } from "@/lib/wa-link";
import { egp, tierPriceLabel } from "@/lib/pricing";
import { livePriceSentence, livePricing } from "@/lib/live-pricing";
import { DemoIcon } from "@/components/DemoIcon";

export const metadata: Metadata = { title: "الاشتراك", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * صفحة الاشتراك الواحدة: بتظهر لما التجربة أو الاشتراك يخلص.
 * بتقول الحالة والسعر الحالي، وبيفتح واتساب برسالة فيها اسم الحساب.
 * مفيش بوابة دفع على الموقع.
 */
export default async function SubscriptionPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login?next=%2Fsubscription");
  const name = auth.name;
  const state = auth.trialEnded ? "فترة التجربة خلصت" : "الاشتراك انتهى";
  const pricing = await livePricing();
  const sentence = await livePriceSentence("teacher");
  const href = activationHref({ kind: "teacher", name, state, priceSentence: sentence });

  return (
    <main className="flex min-h-screen items-center justify-center entry-hero px-4 py-8">
      <section className="card w-full max-w-xl px-6 py-10 text-center">
        <DemoIcon name="clock" size={30} className="mx-auto text-warning-600" />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">اشتراكك محتاج تجديد</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          {state}. عشان تكمّل شغلك على المنصة — الطلاب، الحضور، التصحيح، المولّدات — جدّد الاشتراك.
          التفعيل عن طريق واتساب المنصة: سجّل طلب التفعيل من صفحة اشتراكك وهيفتح واتساب برسالة
          جاهزة، ومفيش دفع على الموقع.
        </p>
        <div className="mt-6 divide-y divide-line border-y border-line text-right">
          {pricing.teacher.map((tier) => (
            <div
              key={tier.id}
              className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 py-3"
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
            أوراق تصحيح زيادة: {pricing.extraPapers.papers} ورقة بـ{pricing.extraPapers.price} جنيه.
          </p>
        </div>
        <Link href="/dashboard/billing" className="btn btn-primary mt-6 w-full px-6 py-3 sm:w-auto">
          سجّل طلب التفعيل من حسابك
        </Link>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="btn mt-6 w-full bg-whatsapp px-6 py-3 text-white hover:bg-whatsapp-hover sm:w-auto"
        >
          <DemoIcon name="message" size={18} />
          اشترك — كلّمنا على واتساب
        </a>
        <p className="mt-5 text-xs text-ink-muted">
          <Link href="/dashboard/settings" className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
            إعدادات الحساب
          </Link>
          {" · "}
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
            الصفحة الرئيسية
          </Link>
        </p>
      </section>
    </main>
  );
}
