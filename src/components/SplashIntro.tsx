"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { ExplorerMark } from "@/components/ExplorerPath";

/**
 * تحميل الديمو المعتمد للزائر على الرئيسية فقط (/ و/?explore=1):
 * شاشة كحلية 5 ثوانٍ بشعار نظملي/NAZEMLY OS والمستكشف
 * و«رحلتك المنظمة بتبدأ من هنا» وشريط تقدم وزر
 * «تخطي الشرح والدخول على طول»، وبعدها لاندنج الديمو على طول —
 * بلا تحويل تسجيل وبلا شرح إضافي. تقليل الحركة: 60ms بس.
 * روابط التسجيل/الدخول المباشرة ومسجل الدخول ما بيشوفوهاش.
 */
const SPLASH_MS = 5000;
const REDUCED_MS = 60;

function hasSessionCookie() {
  return document.cookie
    .split("; ")
    .some((cookie) => cookie.startsWith("sb-") && cookie.includes("auth-token"));
}

function prefersReducedMotion() {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "reduce"
  );
}

export default function SplashIntro() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (pathname !== "/" || hasSessionCookie()) return;
    const duration = prefersReducedMotion() ? REDUCED_MS : SPLASH_MS;
    setVisible(true);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      setProgress(Math.min(100, Math.round((elapsed / duration) * 100)));
      if (elapsed >= duration) {
        window.clearInterval(timer);
        setVisible(false);
      }
    }, duration <= REDUCED_MS ? REDUCED_MS : 100);
    return () => window.clearInterval(timer);
    // مرة واحدة عند أول تحميل للرئيسية.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!visible) return;
    skipRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVisible(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="نظملي بيجهز رحلتك"
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto p-4 text-white"
      style={{ backgroundColor: "#0c1a36" }}
    >
      <div className="w-full max-w-md text-center">
        <span className="brand-chip-lg mx-auto !size-16 ring-1 ring-white/20">
          <BrandMark className="h-10 w-10" />
        </span>
        <p className="mt-4 text-4xl font-extrabold tracking-tight">نظملي</p>
        <p dir="ltr" lang="en" className="mt-1.5 font-latin text-xs font-semibold uppercase tracking-[0.32em] text-white/60">
          NAZEMLY OS
        </p>

        <ExplorerMark className="anim-float mx-auto mt-7 h-36 w-36" />
        <p className="mt-4 text-xl font-extrabold leading-snug">رحلتك المنظمة بتبدأ من هنا</p>

        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="تقدم تجهيز نظملي"
          className="mx-auto mt-7 h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-white/15"
        >
          <div
            className="h-full rounded-full transition-[width] duration-100 ease-linear"
            style={{ width: `${progress}%`, backgroundColor: "#0aa88f" }}
          />
        </div>
        <p className="mt-2 text-xs font-bold text-white/60">
          <span dir="ltr" className="font-latin">{progress}%</span>
        </p>

        <button
          ref={skipRef}
          type="button"
          onClick={() => setVisible(false)}
          className="btn-primary mt-7 px-6 py-3 text-base"
        >
          تخطي الشرح والدخول على طول
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
