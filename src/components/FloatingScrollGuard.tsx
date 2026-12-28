"use client";

import { useEffect } from "react";

/**
 * الأزرار العائمة (واتساب/تيليجرام/الشات) على الهاتف كانت تغطي
 * المحتوى أثناء القراءة — سعر 499 ظهر «49» في لقطة الأسعار الحية.
 * الحل: تنزلق خارج الشاشة أثناء التمرير لأسفل، وتعود فورًا عند
 * التمرير لأعلى أو بعد توقف قصير أو قرب أعلى/أسفل الصفحة، فتبقى
 * في متناول اليد دائمًا ولا تحجب ما يُقرأ. التطبيق الفعلي في
 * globals.css (.nz-floatable) وعلى الهاتف فقط؛ سطح المكتب كما هو.
 */
export default function FloatingScrollGuard() {
  useEffect(() => {
    const root = document.documentElement;
    let lastY = window.scrollY;
    let accum = 0;
    let idleTimer: number | undefined;
    let raf = 0;

    const show = () => root.removeAttribute("data-nz-float-hidden");
    const hide = () => root.setAttribute("data-nz-float-hidden", "1");

    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - lastY;
        lastY = y;
        const nearBottom =
          y + window.innerHeight >= document.documentElement.scrollHeight - 24;
        if (y < 40 || nearBottom) {
          accum = 0;
          show();
        } else if (dy > 0) {
          accum = Math.max(0, accum) + dy;
          if (accum > 24) hide();
        } else if (dy < 0) {
          accum = Math.min(0, accum) + dy;
          if (accum < -12) show();
        }
        window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          accum = 0;
          show();
        }, 1200);
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      window.clearTimeout(idleTimer);
      show();
    };
  }, []);

  return null;
}
