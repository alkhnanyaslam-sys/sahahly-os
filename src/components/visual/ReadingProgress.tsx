"use client";

import { useEffect, useRef, useState } from "react";
import "./visual.css";

/**
 * مؤشر تقدم قراءة خفيف أعلى صفحة الدرس/الملخص: شريط ٤px يتبع التمرير
 * من اليمين (اتجاه القراءة العربي)، بلا أي إزعاج أو حجب للمحتوى.
 * التحديث بـ rAF على التمرير السلبي، وبلا انتقالات مع تقليل الحركة.
 */
export default function ReadingProgress() {
  const barRef = useRef<HTMLElement>(null);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    let raf = 0;
    let lastPct = -1;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${ratio})`;
      const next = Math.round(ratio * 100);
      if (next !== lastPct) {
        lastPct = next;
        setPct(next);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      className="nz-v2-read no-print"
      role="progressbar"
      aria-label="تقدم القراءة"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <i ref={barRef} aria-hidden="true" />
    </div>
  );
}
