import type { Metadata } from "next";
import Link from "next/link";
import { activationHref } from "@/lib/wa-link";
import { livePriceSentence } from "@/lib/live-pricing";
import { DemoIcon } from "@/components/DemoIcon";

export const metadata: Metadata = {
  title: "الحساب موقوف",
  robots: { index: false, follow: false },
};

/**
 * صفحة الحساب الموقوف: بتظهر بدل صفحة الدخول لما الإدارة توقف الحساب.
 * مفيش تفاصيل عن السبب هنا (السبب بيتقال على واتساب)، ومفيش أي دفع على الموقع.
 */
export default async function SuspendedPage() {
  const href = activationHref({
    kind: "teacher",
    name: "صاحب حساب موقوف",
    state: "الحساب موقوف",
    priceSentence: await livePriceSentence("teacher"),
  });

  return (
    <main className="flex min-h-screen items-center justify-center entry-hero px-4 py-8">
      <section className="card w-full max-w-lg px-6 py-10 text-center">
        <DemoIcon name="shield" size={30} className="mx-auto text-danger-600" />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">الحساب موقوف</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          الوصول للحساب متوقف من إدارة المنصة. كلّمنا على واتساب ونقولك السبب وإزاي يرجع يشتغل.
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="btn mt-6 w-full bg-whatsapp px-6 py-3 text-white hover:bg-whatsapp-hover sm:w-auto"
        >
          <DemoIcon name="message" size={16} />
          كلّمنا على واتساب
        </a>
        <p className="mt-4 text-xs text-ink-muted">
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
            رجوع للصفحة الرئيسية
          </Link>
        </p>
      </section>
    </main>
  );
}
