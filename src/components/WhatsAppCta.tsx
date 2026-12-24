"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { whatsappHref, type WhatsAppVariant } from "@/lib/wa-link";


/**
 * الطريق الصادق للاشتراك اليوم: يفتح واتساب برسالة جاهزة تُعرّف المرسل.
 * لا يأخذ أي بيانات ولا يوعد بشيء نيابةً عن صاحب المنتج.
 */
export default function WhatsAppCta({ variant }: { variant?: WhatsAppVariant }) {
  const pathname = usePathname();
  // الطالب بيشوف رسالة الطالب، والباقي بيشوف رسالة المدرس.
  const resolved: WhatsAppVariant = variant ?? (pathname?.startsWith("/student") ? "student" : "teacher");
  // داخل لوحة المدرس لا معنى لدعوة اشتراك: المدرس هو من يُدفع له.
  const onDashboard =
    (pathname?.startsWith("/dashboard") ?? false) || (pathname?.startsWith("/owner") ?? false);
  // اللاندنج زي الديمو بالظبط: مفيش زر واتساب عائم عليها
  // (الدعم موجود في الفوتر وبانر/أزرار الصفحة).
  const onLanding = pathname === "/";
  const [visible, setVisible] = useState(false);
  // بيختفي لما الفوتر يبان، فمش بيقف فوق أي محتوى في آخر الصفحة.
  const [overFooter, setOverFooter] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 600);
    const footer = document.querySelector("footer");
    let observer: IntersectionObserver | null = null;
    if (footer && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => setOverFooter(entries.some((entry) => entry.isIntersecting)),
        { rootMargin: "0px 0px -40px 0px" }
      );
      observer.observe(footer);
    }
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, []);

  const href = whatsappHref(resolved);

  if (onDashboard || onLanding) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="دعم نظملي على واتساب"
      title="دعم نظملي على واتساب"
      className={`no-print fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-pill bg-whatsapp text-white transition-colors duration-200 hover:bg-whatsapp-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-whatsapp-deep sm:bottom-4 sm:left-4 sm:h-12 sm:w-12 ${
        visible && !overFooter ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      <MessageCircle size={20} aria-hidden="true" />
    </a>
  );
}
