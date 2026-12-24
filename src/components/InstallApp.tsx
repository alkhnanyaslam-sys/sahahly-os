"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, Laptop, Share, Smartphone } from "lucide-react";

/**
 * «ثبّت نظملي على الشاشة الرئيسية»: زر تثبيت تلقائي لما المتصفح يوفر
 * beforeinstallprompt، وخطوات يدوية صادقة لأندرويد وآيفون والكمبيوتر
 * لما الزر مش متاح. لو التطبيق مثبت أصلًا بيقول كده ومفيش زر ميت.
 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const STEPS = [
  {
    id: "android",
    label: "أندرويد",
    icon: Smartphone,
    steps: [
      "افتح نظملي في متصفح كروم على موبايلك.",
      "اضغط قائمة النقاط الثلاث ⋮ فوق الشاشة.",
      "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
      "أكّد «تثبيت» وهتلاقي أيقونة نظملي على شاشتك الرئيسية.",
    ],
  },
  {
    id: "iphone",
    label: "آيفون / آيباد",
    icon: Share,
    steps: [
      "افتح نظملي في متصفح سفاري على آيفون أو آيباد.",
      "اضغط زر المشاركة أسفل الشاشة.",
      "اختر «إضافة إلى الشاشة الرئيسية».",
      "اضغط «إضافة» وهتظهر أيقونة نظملي زي أي تطبيق.",
    ],
  },
  {
    id: "desktop",
    label: "كمبيوتر",
    icon: Laptop,
    steps: [
      "افتح نظملي في كروم أو إيدج على الكمبيوتر.",
      "اضغط أيقونة التثبيت في شريط العنوان، أو قائمة المتصفح.",
      "اختر «تثبيت نظملي».",
      "هتفتح في نافذة مستقلة وتتثبت على جهازك.",
    ],
  },
] as const;

export default function InstallApp({
  variant = "card",
  label = "تثبيت كتطبيق",
  className = "",
  listenShortcut = false,
}: {
  variant?: "card" | "strip" | "ghost";
  /** يستقبل اختصار Alt+I من اللاندنج (نسخة واحدة بس). */
  listenShortcut?: boolean;
  /** نص زر الديمو (ghost): «تثبيت كتطبيق» أو «ثبّت نظملي على الشاشة الرئيسية». */
  label?: string;
  className?: string;
}) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showSteps, setShowSteps] = useState(variant === "card");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof STEPS)[number]["id"]>("android");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // الحدث ممكن يكون اتلقط بدري في layout قبل تركيب الزر ده.
    const captured = (window as Window & { __nazemlyInstallPrompt?: BeforeInstallPromptEvent })
      .__nazemlyInstallPrompt;
    if (captured) setDeferred(captured);
    // آيفون/آيباد: افتح خطوات سفاري مباشرة لأن التثبيت المباشر غير متاح هناك.
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) setTab("iphone");
    else if (!/android/i.test(navigator.userAgent)) setTab("desktop");
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) setInstalled(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      setMessage("تمام، نظملي اتثبت على جهازك.");
    };
    const onCaptured = () => {
      const promptEvent = (window as Window & { __nazemlyInstallPrompt?: BeforeInstallPromptEvent })
        .__nazemlyInstallPrompt;
      if (promptEvent) setDeferred(promptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("nazemly:install-prompt", onCaptured);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("nazemly:app-installed", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("nazemly:install-prompt", onCaptured);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("nazemly:app-installed", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!listenShortcut) return;
    const onOpen = () => setOpen(true);
    window.addEventListener("nazemly:open-install", onOpen);
    return () => window.removeEventListener("nazemly:open-install", onOpen);
  }, [listenShortcut]);

  async function install(): Promise<boolean> {
    if (!deferred) {
      // Web Install API (Chrome/Edge سطح المكتب الحديث): ضغطة واحدة
      // تفتح نافذة التثبيت الأصلية فورًا حتى لو beforeinstallprompt
      // لسه ما وصلش بسبب شرط تفاعل/وقت المتصفح. لو غير متاحة أو
      // اترفضت، الخطوات اليدوية آخر بديل بس.
      const nav = navigator as Navigator & { install?: () => Promise<unknown> };
      if (typeof nav.install === "function") {
        try {
          await nav.install();
          setInstalled(true);
          setMessage("تمام، نظملي اتثبت على جهازك.");
          return true;
        } catch {
          // المستخدم ألغى أو المتصفح رفض: نكمل للخطوات تحت.
        }
      }
      setShowSteps(true);
      return false;
    }
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    (window as Window & { __nazemlyInstallPrompt?: BeforeInstallPromptEvent | null })
      .__nazemlyInstallPrompt = null;
    if (choice?.outcome === "accepted") {
      setMessage("جاري التثبيت… هتلاقي نظملي على شاشتك الرئيسية.");
      return true;
    }
    setMessage("مفيش مشكلة، تقدر تثبّته في أي وقت بالخطوات اللي تحت.");
    setShowSteps(true);
    return false;
  }

  const active = STEPS.find((item) => item.id === tab) ?? STEPS[0];

  const body = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Download size={18} aria-hidden="true" className="text-primary" />
            ثبّت نظملي على الشاشة الرئيسية
          </h3>
          <p className="mt-1 text-caption leading-7 text-ink-soft">
            أيقونة على شاشتك تفتح نظملي على طول، من غير ما تدور على الرابط كل مرة.
          </p>
        </div>
        {installed ? (
          <span className="badge-accent min-h-11 px-3">
            <CheckCircle2 size={15} aria-hidden="true" /> مثبت على جهازك
          </span>
        ) : (
          <button type="button" onClick={install} className="btn-primary shrink-0 px-5">
            <Download size={16} aria-hidden="true" />
            {deferred ? "ثبّت نظملي دلوقتي" : "طريقة التثبيت"}
          </button>
        )}
      </div>

      {message ? (
        <p role="status" className="alert alert-success mt-3">
          {message}
        </p>
      ) : null}

      {!installed && showSteps ? (
        <div className="mt-4">
          <div className="tabs" role="tablist" aria-label="خطوات التثبيت حسب الجهاز">
            {STEPS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className="tab"
              >
                <item.icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>
          <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-caption leading-7 text-ink-soft">
            {active.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {!deferred ? (
            <p className="mt-2 text-xs leading-6 text-ink-muted">
              زر التثبيت التلقائي بيظهر لما متصفحك يدعمه؛ الخطوات دي شغالة دائمًا.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );


  if (variant === "ghost") {
    // زر الديمو الشبحي + نافذة yInstallModal بنصوصها وخطواتها حرفيًا،
    // وزر تثبيت تلقائي حقيقي لما المتصفح يوفر beforeinstallprompt.
    return (
      <>
        <button
          type="button"
          className={`nz-ghost-btn ${className}`}
          onClick={() => {
            if (installed) { setOpen(true); return; }
            // التثبيت الأصلي أولًا بضغطة واحدة؛ نافذة الخطوات
            // بتتفتح بس لو التثبيت المباشر ما تمش.
            void install().then((done) => { if (!done) setOpen(true); });
          }}
        >
          <Download size={17} aria-hidden="true" /> {label}
        </button>
        {open ? (
          <div
            className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبّت نظملي على الشاشة الرئيسية"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-[760px] rounded-[20px] bg-surface p-6 text-ink shadow-raised"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="flex items-center gap-2 text-lg font-extrabold">
                <Download size={20} aria-hidden="true" /> ثبّت نظملي على الشاشة الرئيسية
              </h3>
              <p className="mt-2 leading-[1.85] text-ink-muted">
                افتح نظملي بضغطة واحدة زي أي تطبيق، وجلستك المحفوظة هتدخّلك مباشرة للوحتك.
              </p>
              {installed ? (
                <p className="mt-4 rounded-[13px] border border-emerald-300 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  <CheckCircle2 size={16} aria-hidden="true" className="inline" />{" "}
                  <b>نظملي مثبّتة بالفعل</b> على الجهاز ده أو شغالة كتطبيق مستقل.
                </p>
              ) : null}
              {deferred && !installed ? (
                <button
                  type="button"
                  className="nz-btn nz-teal nz-block"
                  style={{ marginTop: "1rem" }}
                  onClick={() => void install()}
                >
                  <Download size={17} aria-hidden="true" /> ثبّت دلوقتي من المتصفح
                </button>
              ) : null}
              {message ? (
                <p role="status" className="mt-3 text-sm font-semibold">
                  {message}
                </p>
              ) : null}
              <div className="nz-install-grid">
                <div className="nz-phone" aria-hidden="true">
                  <div className="nz-notch" />
                  <div className="nz-app-ic">ن</div>
                  <small>نظملي</small>
                  <p className="mt-2 text-xs text-ink-muted">
                    أيقونة على
                    <br />
                    الشاشة الرئيسية
                  </p>
                </div>
                <div>
                  <div className="nz-seg" role="tablist" aria-label="نوع الجهاز">
                    {STEPS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === item.id}
                        className={tab === item.id ? "nz-on" : undefined}
                        onClick={() => setTab(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <ol className="nz-steps-num">
                    {active.steps.map((step) => (
                      <li key={step}>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
              <p className="mt-4 text-sm leading-[1.8] text-ink-muted">
                بصراحة: ظهور زر التثبيت التلقائي بيعتمد على متصفحك. لو الزر ما ظهرش،
                الخطوات اللي فوق هي الطريقة المضمونة على جهازك.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="nz-btn" onClick={() => setOpen(false)}>
                  تمام، فهمت
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  if (variant === "strip") {
    return <div className="card-dense">{body}</div>;
  }
  return <section aria-label="تثبيت نظملي كتطبيق" className="card p-5 sm:p-6">{body}</section>;
}
