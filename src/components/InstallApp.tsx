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
      "افتح نظملي في متصفح Chrome.",
      "دوس على ⋮ فوق، واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
      "أكّد التثبيت، وهتلاقي أيقونة نظملي على شاشتك.",
    ],
  },
  {
    id: "iphone",
    label: "آيفون",
    icon: Share,
    steps: [
      "افتح نظملي في متصفح Safari.",
      "دوس زر المشاركة، واختار «إضافة إلى الشاشة الرئيسية».",
      "دوس «إضافة»، وهتلاقي أيقونة نظملي على شاشتك.",
    ],
  },
  {
    id: "desktop",
    label: "كمبيوتر",
    icon: Laptop,
    steps: [
      "افتح نظملي في Chrome أو Edge.",
      "دوس أيقونة التثبيت في شريط العنوان، أو ⋮ ثم «تثبيت نظملي».",
      "أكّد، وهيفتح نظملي في نافذة لوحده زي أي برنامج.",
    ],
  },
] as const;

export default function InstallApp({ variant = "card" }: { variant?: "card" | "strip" }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showSteps, setShowSteps] = useState(variant === "card");
  const [tab, setTab] = useState<(typeof STEPS)[number]["id"]>("android");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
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
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!deferred) {
      setShowSteps(true);
      return;
    }
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    if (choice?.outcome === "accepted") {
      setMessage("جاري التثبيت… هتلاقي نظملي على شاشتك الرئيسية.");
    } else {
      setMessage("مفيش مشكلة، تقدر تثبّته في أي وقت بالخطوات اللي تحت.");
      setShowSteps(true);
    }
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

  if (variant === "strip") {
    return <div className="card-dense">{body}</div>;
  }
  return <section aria-label="تثبيت نظملي كتطبيق" className="card p-5 sm:p-6">{body}</section>;
}
