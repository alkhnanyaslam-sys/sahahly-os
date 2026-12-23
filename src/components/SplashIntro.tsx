"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  BookOpenCheck,
  GraduationCap,
  QrCode,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import BrandMark from "@/components/BrandMark";

/**
 * أول دخول للزائر بس: لودينج متحرك ٥ ثوانٍ بزر تخطي واضح وشريط تقدم،
 * بعده شرح قصير حماسي وزرا بدء طالب/مدرس.
 * - مبيظهرش لمن سجل دخوله (كوكي جلسة Supabase) ولا كل مرة (تخزين محلي).
 * - مع تقليل الحركة اللودينج بيختفي فورًا وبنروح للشرح على طول.
 * - زر «شرح نظملي» في النافبار بيرجع للشرح في أي وقت (حدث nazemly:open-intro).
 */
export const INTRO_SEEN_KEY = "nazemly-intro-seen";
export const OPEN_INTRO_EVENT = "nazemly:open-intro";
const SPLASH_MS = 5000;

const PHRASES = [
  "بنجهز رحلة مذاكرتك…",
  "بنرتب فصلك وطلابك…",
  "بنظبط بنك الأسئلة والمراجعة…",
];

// مناطق شغل داخلية وحالات خاصة: الـSplash للزائر على الصفحات العامة بس.
const APP_AREAS = [
  "/student",
  "/dashboard",
  "/owner",
  "/figure-viewer",
  "/maintenance",
  "/suspended",
  "/trial-ended",
  "/subscription",
  "/contest",
  "/join",
];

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
  const [step, setStep] = useState<"hidden" | "splash" | "intro">("hidden");
  const [progress, setProgress] = useState(0);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // من غير تخزين محلي: على الأقل متظهرش تاني في نفس الجلسة.
      try {
        window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
      } catch {
        /* تجاهل */
      }
    }
    setStep("hidden");
  }, []);

  // أول زيارة لزائر غير مسجل، خارج مناطق الشغل الداخلية.
  useEffect(() => {
    const path = pathname ?? "/";
    if (APP_AREAS.some((area) => path === area || path.startsWith(`${area}/`))) return;
    let seen = false;
    try {
      seen =
        window.localStorage.getItem(INTRO_SEEN_KEY) === "1" ||
        window.sessionStorage.getItem(INTRO_SEEN_KEY) === "1";
    } catch {
      seen = false;
    }
    if (seen || hasSessionCookie()) return;
    if (prefersReducedMotion()) {
      setStep("intro");
      return;
    }
    setStep("splash");
    setProgress(0);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      setProgress(Math.min(100, Math.round((elapsed / SPLASH_MS) * 100)));
      if (elapsed >= SPLASH_MS) {
        window.clearInterval(timer);
        setStep("intro");
      }
    }, 100);
    return () => window.clearInterval(timer);
    // مرة واحدة عند أول تحميل، مش مع كل تنقل.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // عودة للشرح من النافبار في أي وقت.
  useEffect(() => {
    const open = () => setStep("intro");
    window.addEventListener(OPEN_INTRO_EVENT, open);
    return () => window.removeEventListener(OPEN_INTRO_EVENT, open);
  }, []);

  useEffect(() => {
    if (step === "splash") skipRef.current?.focus();
    if (step === "intro") closeRef.current?.focus();
    if (step === "hidden") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [step, finish]);

  if (step === "hidden") return null;

  const phrase = PHRASES[Math.min(PHRASES.length - 1, Math.floor(progress / 34))];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={step === "splash" ? "نظملي بيجهز" : "شرح سريع لنظملي"}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto p-4"
      style={{
        background:
          "radial-gradient(40rem 24rem at 85% -6rem, rgba(37,99,235,.35), transparent 65%), radial-gradient(32rem 20rem at 10% 110%, rgba(13,148,136,.3), transparent 65%), #0B1F3A",
      }}
    >
      {step === "splash" ? (
        <div className="w-full max-w-md text-center text-white">
          <div className="anim-float mx-auto flex size-20 items-center justify-center rounded-[1.4rem] bg-white/10 ring-1 ring-inset ring-white/20">
            <BrandMark className="h-11 w-11" />
          </div>
          <p className="mt-5 text-3xl font-extrabold tracking-tight">نظملي</p>
          <p dir="ltr" lang="en" className="mt-1 font-latin text-[11px] font-semibold uppercase tracking-[0.28em] text-white/60">
            NAZEMLY OS
          </p>

          {/* مسار تعلم منقط بيتملى مع التقدم */}
          <div className="relative mx-auto mt-9 flex max-w-xs items-center justify-between" aria-hidden="true">
            <span className="absolute inset-x-5 top-1/2 -translate-y-1/2 border-t-[3px] border-dotted border-white/25" />
            {[BookOpenCheck, Target, Sparkles].map((Icon, index) => {
              const active = progress >= (index + 1) * 30;
              return (
                <span
                  key={index}
                  className={`relative z-10 flex size-11 items-center justify-center rounded-full border-2 transition-colors duration-300 ${
                    active
                      ? "anim-pop border-teal-300 bg-teal-500 text-white"
                      : "border-white/30 bg-[#0B1F3A] text-white/60"
                  }`}
                >
                  <Icon size={19} />
                </span>
              );
            })}
          </div>

          <p aria-live="polite" className="mt-7 min-h-7 text-sm font-semibold text-white/85">
            {phrase}
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="تقدم تجهيز نظملي"
            className="mx-auto mt-3 h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-gradient-to-l from-sky-400 via-teal-400 to-violet-400 transition-[width] duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 text-xs font-bold text-white/60">
            <span dir="ltr" className="font-latin">{progress}%</span>
          </p>

          <button
            ref={skipRef}
            type="button"
            onClick={() => setStep("intro")}
            className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-control bg-white px-6 py-2.5 text-sm font-extrabold text-[#0B1F3A] transition-colors hover:bg-sky-100"
          >
            تخطي
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="card w-full max-w-2xl p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-control bg-sky-600 text-white">
                <BrandMark className="h-[22px] w-[22px]" />
              </span>
              <span className="text-lg font-extrabold text-ink">أهلًا بيك في نظملي</span>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={finish}
              aria-label="إغلاق الشرح"
              className="flex size-11 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-surface-muted hover:text-ink"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <h2 className="mt-5 text-2xl font-extrabold leading-snug text-ink">
            مذاكرتك رحلة منظمة… وفصلك كله تحت سيطرتك
          </h2>
          <p className="mt-2 text-body leading-8 text-ink-soft">
            نظملي بيجمع الطالب والمدرس في مكان واحد: الطالب يعرف يذاكر إيه ويراجع غلطاته،
            والمدرس يصحح ويتابع الحضور والاشتراكات من شاشة واحدة.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <article className="card-dense border-sky-200 bg-sky-50 p-4">
              <p className="flex items-center gap-2 font-extrabold text-ink">
                <GraduationCap size={19} aria-hidden="true" className="text-sky-600" />
                للطالب
              </p>
              <ul className="mt-2 space-y-1.5 text-caption leading-7 text-ink-soft">
                <li className="flex gap-1.5"><Target size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />خطة مذاكرة ومراجعة لأخطائك في وقتها.</li>
                <li className="flex gap-1.5"><BookOpenCheck size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />كويزات من بنك أسئلة بإجابات وشرح فوري.</li>
              </ul>
              <Link href="/student/signup" onClick={finish} className="btn-primary mt-4 w-full justify-center px-5 py-3">
                ابدأ كطالب
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
            </article>

            <article className="card-dense p-4" style={{ borderColor: "var(--violet-soft)", backgroundColor: "var(--violet-soft)" }}>
              <p className="flex items-center gap-2 font-extrabold text-ink">
                <Users size={19} aria-hidden="true" style={{ color: "var(--violet)" }} />
                للمدرس والسنتر
              </p>
              <ul className="mt-2 space-y-1.5 text-caption leading-7 text-ink-soft">
                <li className="flex gap-1.5"><BookOpenCheck size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />تصحيح ورق طلابك سؤال بسؤال واعتمادك النهائي.</li>
                <li className="flex gap-1.5"><QrCode size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />حضور بالكود واشتراك الشهر على شاشة واحدة.</li>
              </ul>
              <Link href="/signup" onClick={finish} className="btn-teal mt-4 w-full justify-center px-5 py-3">
                ابدأ كمدرس
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
            </article>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-xs leading-6 text-ink-muted">
              تقدر ترجع للشرح ده في أي وقت من زر «شرح نظملي» فوق.
            </p>
            <button type="button" onClick={finish} className="btn-secondary px-5">
              تخطي الشرح
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
