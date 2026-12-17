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
  const onDashboard = pathname?.startsWith("/dashboard") ?? false;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 600);
    return () => clearTimeout(timer);
  }, []);

  const href = whatsappHref(resolved);

  if (onDashboard) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا على واتساب للاشتراك"
      title="كلّمنا على واتساب"
      className={`no-print fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-pill bg-whatsapp text-white shadow-pop transition-all duration-300 hover:bg-whatsapp-hover hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-whatsapp-deep sm:bottom-5 sm:left-5 sm:h-14 sm:w-14 ${
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      }`}
    >
      <MessageCircle size={20} aria-hidden="true" />
    </a>
  );
}
