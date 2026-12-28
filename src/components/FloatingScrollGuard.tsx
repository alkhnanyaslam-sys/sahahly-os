"use client";

import { useEffect } from "react";

/**
 * حارس الأزرار العائمة على الهاتف (≤820px فقط): أثناء التمرير لأسفل
 * تنزلق الأزرار (.nz-floatable: واتساب/تيليجرام/شات) خارج الشاشة عشان
 * ما تغطيش المحتوى (زي سعر 499 في صفحة الأسعار)، وتعود عند التمرير
 * لأعلى أو توقف التمرير 1.2 ثانية أو تركيز لوحة المفاتيح.
 * سطح المكتب كما هو: لا إخفاء أبدًا.
 */
const MOBILE_QUERY = "(max-width: 820px)";
const IDLE_MS = 1200;
const TOP_ZONE = 80;
const DOWN_THRESHOLD = 24;

export default function FloatingScrollGuard() {
  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const root = document.documentElement;
    let lastY = window.scrollY;
    let downAccum = 0;
    let idleTimer: number | undefined;
    let ticking = false;

    const show = () => {
      downAccum = 0;
      if (root.dataset.nzFloatHidden) delete root.dataset.nzFloatHidden;
    };
    const hide = () => {
      // لا نخفي زرًا يُسحب أو مضغوطًا الآن (واتساب قابل للسحب)
      if (document.querySelector(".nz-floatable:active")) return;
      root.dataset.nzFloatHidden = "1";
    };
    const armIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(show, IDLE_MS);
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        if (!media.matches) {
          show();
          lastY = window.scrollY;
          return;
        }
        const y = window.scrollY;
        const dy = y - lastY;
        lastY = y;
        if (y <= TOP_ZONE || dy < -4) {
          show();
        } else if (dy > 0) {
          downAccum += dy;
          if (downAccum >= DOWN_THRESHOLD) hide();
        }
        armIdle();
      });
    };

    // تركيز لوحة المفاتيح (أو أي تركيز) يُعيد الأزرار فورًا
    const onFocusIn = () => show();
    const onMediaChange = () => {
      if (!media.matches) show();
      lastY = window.scrollY;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocusIn);
    media.addEventListener("change", onMediaChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("focusin", onFocusIn);
      media.removeEventListener("change", onMediaChange);
      window.clearTimeout(idleTimer);
      show();
    };
  }, []);

  return null;
}
