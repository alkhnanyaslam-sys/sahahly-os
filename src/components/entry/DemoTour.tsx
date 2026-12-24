"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { ExplorerMark } from "@/components/ExplorerPath";

/**
 * جولة إرشادية حماسية في لاندنج الديمو: خطوات مرقمة بتنقّل فعلي
 * لأقسام الصفحة (الشرح الصوتي ← بطاقتا البدء ← أربع خطوات ←
 * الدعم والفوتر) بزر التالي/السابق/إنهاء، وبتتقفل بـEscape.
 */
const TOUR_STEPS = [
  {
    target: "#explainer",
    title: "اسمع الشرح في ٣١ ثانية",
    body: "مشهد للطالب ومشهد للمدرس بصوت عربي ونص مصاحب — شغّله واتحكم فيه براحتك.",
  },
  {
    target: "#choose",
    title: "اختار رحلتك",
    body: "طالب يذاكر وهو مطمّن، أو مدرس فصله كله تحت سيطرته. كل بطاقة فيها مميزاتها الحقيقية.",
  },
  {
    target: "#steps",
    title: "أربع خطوات بس وتبدأ",
    body: "حساب، تأكيد بريد بالكود، ظبّط رحلتك، وابدا على طول — مواد الطالب بتفتح تلقائيًا.",
  },
  {
    target: "footer",
    title: "الدعم دايمًا جنبك",
    body: "واتساب وبريد الدعم، الأسعار والأسئلة والخصوصية والشروط، وحالة الخدمة وتثبيت التطبيق.",
  },
] as const;

export default function DemoTour() {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (step === null) return;
    const target = document.querySelector(TOUR_STEPS[step].target);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStep(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step]);

  if (step === null) {
    return (
      <button type="button" onClick={() => setStep(0)} className="btn-secondary px-4">
        <Compass size={16} aria-hidden="true" />
        جولة سريعة
      </button>
    );
  }

  const current = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;

  return (
    <>
      <button type="button" onClick={() => setStep(0)} className="btn-secondary px-4">
        <Compass size={16} aria-hidden="true" />
        جولة سريعة
      </button>
      <div
        role="dialog"
        aria-modal="false"
        aria-label={`جولة نظملي — الخطوة ${step + 1} من ${TOUR_STEPS.length}`}
        className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-panel border border-line bg-surface p-5 shadow-raised sm:inset-x-auto sm:start-6 sm:mx-0"
      >
        <div className="flex items-start gap-3">
          <ExplorerMark className="anim-float h-14 w-14 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-primary-deep">
              جولة نظملي · {step + 1} من {TOUR_STEPS.length}
            </p>
            <h2 className="mt-1 font-extrabold text-ink">{current.title}</h2>
            <p className="mt-1 text-caption leading-7 text-ink-soft">{current.body}</p>
          </div>
          <button
            type="button"
            onClick={() => setStep(null)}
            aria-label="إنهاء الجولة"
            className="flex size-11 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-surface-muted hover:text-ink"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStep((value) => Math.max((value ?? 0) - 1, 0))}
            disabled={step === 0}
            className="btn-secondary px-4 disabled:invisible"
          >
            <ArrowRight size={15} aria-hidden="true" />
            السابق
          </button>
          {last ? (
            <button type="button" onClick={() => setStep(null)} className="btn-primary flex-1 px-4">
              يلا نبدأ
              <ArrowLeft size={15} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep((value) => Math.min((value ?? 0) + 1, TOUR_STEPS.length - 1))}
              className="btn-primary flex-1 px-4"
            >
              التالي
              <ArrowLeft size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
