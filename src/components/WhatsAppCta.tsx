"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

const NUMBER = "201016295024";

const MESSAGES = {
  teacher:
    "السلام عليكم، أنا مدرس/صاحب سنتر وعايز أعرف أكتر عن NAZEMLY OS والاشتراك.",
  student:
    "السلام عليكم، أنا طالب وعايز أعرف أكتر عن اشتراك الطلاب في NAZEMLY OS.",
} as const;

/**
 * الطريق الصادق للاشتراك اليوم: يفتح واتساب برسالة جاهزة تُعرّف المرسل.
 * لا يأخذ أي بيانات ولا يوعد بشيء نيابةً عن صاحب المنتج.
 */
export default function WhatsAppCta({ variant = "teacher" }: { variant?: keyof typeof MESSAGES }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 600);
    return () => clearTimeout(timer);
  }, []);

  const href = `https://wa.me/${NUMBER}?text=${encodeURIComponent(MESSAGES[variant])}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا على واتساب للاشتراك"
      className={`no-print fixed bottom-5 left-5 z-40 inline-flex items-center gap-2.5 rounded-pill bg-[#25D366] px-4 py-3 text-sm font-bold text-white shadow-pop transition-all duration-300 hover:bg-[#1FB855] hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#128C7E] ${
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      }`}
    >
      <MessageCircle size={20} aria-hidden="true" />
      <span className="hidden sm:inline">اشترك أو اسأل على واتساب</span>
    </a>
  );
}
