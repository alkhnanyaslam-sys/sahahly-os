import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, ShieldAlert } from "lucide-react";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "الحساب موقوف",
  robots: { index: false, follow: false },
};

/**
 * صفحة الحساب الموقوف: بتظهر بدل صفحة الدخول لما الإدارة توقف الحساب.
 * مفيش تفاصيل عن السبب هنا (السبب بيتقال على واتساب)، ومفيش أي دفع على الموقع.
 */
export default function SuspendedPage() {
  const href = activationHref({
    kind: "teacher",
    name: "صاحب حساب موقوف",
    state: "الحساب موقوف",
    priceSentence: priceSentence("teacher", null),
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-muted px-4">
      <section className="card w-full max-w-lg px-6 py-10 text-center">
        <ShieldAlert size={30} className="mx-auto text-danger-600" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">الحساب موقوف</h1>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          الوصول للحساب متوقف من إدارة المنصة. كلّمنا على واتساب ونقولك السبب وإزاي يرجع يشتغل.
        </p>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-pill bg-whatsapp px-5 py-2.5 text-sm font-bold text-white shadow-pop hover:bg-whatsapp-hover"
        >
          <MessageCircle size={16} aria-hidden="true" />
          كلّمنا على واتساب
        </a>
        <p className="mt-4 text-xs text-ink-muted">
          <Link href="/" className="font-semibold hover:text-sky-700">
            رجوع للصفحة الرئيسية
          </Link>
        </p>
      </section>
    </main>
  );
}
