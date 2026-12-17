import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, LogIn } from "lucide-react";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "انتهت فترة التجربة",
  robots: { index: false, follow: false },
};

const WHATSAPP = `https://wa.me/201016295024?text=${encodeURIComponent(
  "السلام عليكم، حسابي على NAZEMLY OS انتهت فترة تجربته وعايز أفعّله."
)}`;

export default function TrialEndedPage() {
  return (
    <main className="flex min-h-[calc(100vh-10rem)] items-center justify-center px-4 py-16">
      <div className="card w-full max-w-xl p-7 sm:p-10">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
          <CalendarClock size={24} aria-hidden="true" />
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
            className="btn w-full bg-[#25D366] px-6 py-3 text-white hover:bg-[#1FB855] sm:w-auto"
          >
            فعّل حسابك على واتساب
          </a>
          <Link href="/login" className="btn-secondary w-full px-6 py-3 sm:w-auto">
            <LogIn size={16} aria-hidden="true" />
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
