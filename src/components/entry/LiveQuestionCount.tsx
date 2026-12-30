"use client";

import { useEffect, useRef, useState } from "react";

const REFRESH_MS = 60_000;

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(value)));
}

/**
 * بطاقة عدد الأسئلة الحية البارزة على لاندنج الزائر.
 * تبدأ برقم الخادم الحالي من مصدر العدّ الواحد، وتحدّث نفسها كل دقيقة
 * من `/api/question-count` حتى يفضل الرقم حيًا أولًا بأول لو الصفحة
 * فضلت مفتوحة، من غير ما يرجع لصفر عند كل تحديث.
 */
export default function LiveQuestionCount({ initial }: { initial: number | null }) {
  const [count, setCount] = useState<number | null>(initial);
  const [displayCount, setDisplayCount] = useState<number | null>(initial);
  const displayRef = useRef<number | null>(initial);
  const cardRef = useRef<HTMLElement>(null);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    displayRef.current = displayCount;
  }, [displayCount]);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || count === null || hasAnimatedRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      hasAnimatedRef.current = true;
      setDisplayCount(count);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || hasAnimatedRef.current) return;
        hasAnimatedRef.current = true;
        observer.disconnect();

        const target = count;
        const start = Math.max(0, Math.floor(target * 0.92));
        const startedAt = performance.now();
        const tick = (now: number) => {
          const progress = Math.min(1, (now - startedAt) / 1100);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplayCount(Math.round(start + (target - start) * eased));
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.35 },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [count]);

  useEffect(() => {
    if (count === null) return;
    if (!hasAnimatedRef.current) {
      setDisplayCount(count);
      return;
    }
    const from = displayRef.current ?? count;
    if (from === count) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayCount(count);
      return;
    }
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 650);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayCount(Math.round(from + (count - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [count]);

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      try {
        const response = await fetch("/api/question-count", {
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return;
        const data = (await response.json()) as { total?: unknown };
        if (!cancelled && typeof data.total === "number" && data.total > 0) {
          setCount(data.total);
        }
      } catch {
        // آخر عدد معروف يفضل ظاهرًا لو الشبكة وقعت لحظة.
      }
    };

    if (initial === null) void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, [initial]);

  return (
    <article
      ref={cardRef}
      className="nz-live-question-card nz-magic-spot"
      aria-label={
        count === null
          ? "سؤال في بنك أسئلة نظملي، والعدد بيتحدث أول بأول"
          : `${formatCount(count)} سؤال في بنك أسئلة نظملي، وبيتحدث أول بأول`
      }
    >
      <div className="nz-live-question-top">
        <span className="nz-live-question-live">
          <i aria-hidden="true" />
          بيتحدث أول بأول
        </span>
        <span className="nz-live-question-label">سؤال في بنك أسئلة نظملي</span>
      </div>
      <div className="nz-live-question-bottom">
        <b className="nz-live-question-count nz-num" aria-live="polite">
          {displayCount === null ? "—" : formatCount(displayCount)}
        </b>
        <span className="nz-live-question-tags" aria-hidden="true">
          <span>مصنّفة بالصف والمادة</span>
          <span>حسب المستوى والجزئية</span>
          <span>شرح بعد كل إجابة</span>
        </span>
      </div>
    </article>
  );
}
