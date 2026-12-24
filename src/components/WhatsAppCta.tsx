"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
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
      className={`no-print fixed bottom-[calc(1.2rem+env(safe-area-inset-bottom))] right-[1.2rem] z-[109] inline-flex h-14 w-14 items-center justify-center rounded-full border-[3px] border-white bg-[#1faa55] text-white shadow-[0_14px_30px_-10px_rgba(31,170,85,.65)] transition-colors duration-200 hover:bg-[#178a44] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-whatsapp-deep ${
        visible && !overFooter ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      {/* أيقونة واتساب نفسها من الديمو حرفيًا (xBrandIcon whatsapp) */}
      <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="10" fill="#25D366" />
        <path
          fill="#fff"
          d="M12 5.2a6.7 6.7 0 0 0-5.7 10.1L5.2 19l3.8-1A6.7 6.7 0 1 0 12 5.2Zm3.5 9.4c-.15.42-.87.8-1.2.83-.31.03-.7.14-2.35-.5-1.98-.78-3.24-2.8-3.34-2.93-.1-.13-.8-1.07-.8-2.04s.5-1.45.68-1.65c.18-.2.4-.25.53-.25h.38c.12 0 .28-.05.44.34l.63 1.54c.05.13.09.28.02.45l-.29.42-.3.34c-.1.1-.2.21-.09.41.12.2.53.87 1.14 1.41.78.7 1.44.92 1.65 1.02.2.1.32.09.44-.05l.62-.73c.13-.17.26-.14.44-.09l1.53.72c.18.09.3.13.35.21.04.07.04.42-.11.84Z"
        />
      </svg>
    </a>
  );
}
