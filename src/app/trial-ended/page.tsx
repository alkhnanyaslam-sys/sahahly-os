import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { DemoIcon } from "@/components/DemoIcon";
import { WHATSAPP_NUMBER } from "@/lib/wa-link";

export const metadata: Metadata = {
  title: "انتهت فترة التجربة",
  robots: { index: false, follow: false },
};

const WHATSAPP = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
  "السلام عليكم، حسابي على NAZEMLY OS انتهت فترة تجربته وعايز أفعّله."
)}`;

export default function TrialEndedPage() {
  return (
    <main className="entry-hero flex min-h-[calc(100vh-10rem)] items-center justify-center px-4 py-16">
      <div className="card w-full max-w-xl p-6 sm:p-8">
        <span className="tile-accent">
          <DemoIcon name="calendar" size={24} />
        </span>

        <h1 className="mt-6 text-2xl font-bold text-ink">انتهت فترة التجربة المجانية</h1>
        <p className="mt-3 text-sm leading-8 text-ink-soft">
          سبعة أيام كاملة على {siteConfig.name} وصلت لنهايتها. بياناتك كما هي: الطلاب
          والمجموعات والحضور والاشتراكات والأوراق المصححة لم يُحذف منها شيء، وكلها في
          انتظارك.
        </p>
        <p className="mt-3 text-sm leading-8 text-ink-soft">
          للاستمرار، كلّمنا على واتساب وفعّلنا حسابك. لا يوجد أي مبلغ مسحوب تلقائيًا، ولا
          بطاقة محفوظة عندنا.
        </p>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <a
            href={WHATSAPP}
            target="_blank"
            rel="noopener noreferrer"
            className="btn w-full bg-whatsapp px-6 py-3 text-white hover:bg-whatsapp-hover sm:w-auto"
          >
            فعّل حسابك على واتساب
          </a>
          <Link href="/login" className="btn-secondary w-full px-6 py-3 sm:w-auto">
            <DemoIcon name="login" size={16} />
            تسجيل الدخول بحساب آخر
          </Link>
        </div>

        <p className="mt-6 text-xs leading-6 text-ink-muted">
          تعتقد أن هذا خطأ؟ راسلنا على نفس الرقم وسنراجع الحساب.
        </p>
      </div>
    </main>
  );
}
