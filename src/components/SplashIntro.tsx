"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { DemoExplorer, DemoLogoLock } from "@/components/entry/DemoArt";

/**
 * سبلاش الديمو v10 حرفيًا (renderIntro + .splash في index.html):
 * تدرج كحلي-أزرق، شعار أفقي logoLock، مستكشف explorer(250)،
 * «رحلتك المنظمة بتبدأ من هنا» + «بنجهّز لك الطريق… لحظة واحدة بس»،
 * مسار منقط بنقطة برتقالية متحركة (splash-path)، شريط تقدم متدرج
 * splash-bar بلا نسبة مئوية، وزر شفاف بإطار
 * «تخطي الشرح والدخول على طول ←». مدة 4 ثوانٍ مع تخطي (طلب إسلام).
 * بتظهر مرة واحدة بس في الجلسة (sessionStorage nz-splash-seen + حارس
 * قبل أول رسم في layout فلا وميض ولا تكرار مع التنقل الكامل)،
 * سواء فيه جلسة مسجلة أو لا، ومن أول رسم للصفحة مش بعد الترطيب.
 * تقليل الحركة: 60ms (في المرجع .splash مخفية مع reduced-motion).
 */
// 4 ثوانٍ كاملة ثم تختفي، وشريط التقدم بنفس المدة في globals.css
const SPLASH_MS = 4000;
const REDUCED_MS = 60;
const SEEN_KEY = "nz-splash-seen";

function splashSeen() {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSplashSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* التخزين غير متاح: السبلاش هتظهر تاني مع التنقل الكامل بس */
  }
}

function prefersReducedMotion() {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "reduce"
  );
}

function isEntryPath(pathname: string | null) {
  if (!pathname) return true;
  return (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/student") ||
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/owner")
  );
}

export default function SplashIntro() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(() => isEntryPath(pathname));
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const startedRef = useRef(false);

  const dismiss = () => {
    markSplashSeen();
    setVisible(false);
  };

  useEffect(() => {
    if (startedRef.current || !pathname) return;
    startedRef.current = true;
    if (!isEntryPath(pathname) || splashSeen()) {
      setVisible(false);
      return;
    }
    // اتشافت خلاص في الجلسة دي: علّم من دلوقتي عشان أي تنقل كامل
    // بعد كده ما يعيدهاش (من غير ما نخفيها في العرض الحالي).
    markSplashSeen();
    const duration = prefersReducedMotion() ? REDUCED_MS : SPLASH_MS;
    const timer = window.setTimeout(() => setVisible(false), duration);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!visible) return;
    // لو اتشافت قبل كده في الجلسة، الحارس في layout مخفيها أصلًا:
    // ما نركّزش على زر التخطي ولا نقفل تمرير الصفحة.
    if (document.documentElement.dataset.nzSplash === "seen") return;
    skipRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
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
    <div className="nz-splash" role="dialog" aria-modal="true" aria-label="شاشة تحميل نظملي">
      <div className="nz-splash-in">
        <DemoLogoLock />
        <div className="nz-splash-explorer">
          <DemoExplorer width={250} />
        </div>
        <h2>رحلتك المنظمة بتبدأ من هنا</h2>
        <p>بنجهّز لك الطريق… لحظة واحدة بس</p>
        <svg className="nz-splash-path" viewBox="0 0 380 44" aria-hidden="true">
          <path
            d="M370 36 C300 4 240 42 185 20 C130 0 70 40 12 14"
            fill="none"
            stroke="rgba(255,255,255,.35)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="1 12"
          />
          <circle r="7" fill="#f2a93b" stroke="#fff" strokeWidth="2.5">
            <animateMotion
              dur=".95s"
              fill="freeze"
              path="M370 36 C300 4 240 42 185 20 C130 0 70 40 12 14"
            />
          </circle>
        </svg>
        <div className="nz-splash-bar" aria-hidden="true">
          <i />
        </div>
        <button
          ref={skipRef}
          type="button"
          className="nz-splash-skip"
          onClick={dismiss}
        >
          تخطي الشرح والدخول على طول ←
        </button>
      </div>
    </div>
  );
}
