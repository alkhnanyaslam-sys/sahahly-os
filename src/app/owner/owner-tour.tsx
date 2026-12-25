"use client";

import { useEffect, useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";

/**
 * جولة المالك من الديمو حرفيًا (xTourSteps لشاشة المالك):
 * نفس الخطوات الثلاث ونفس بطاقة .x-tour وتمييز .x-hl،
 * والنص الثالث بأرقام حقيقية بدل «تجريبية».
 */
const STEPS: [string, string, string][] = [
  [".nz-oside", "لوحة المالك", "كل أقسام التحكم هنا: طلاب ومدرسين وبنك وأسعار وإعلانات."],
  ["#x-owner-quick", "إشعارات وإعلانات", "من هنا تبعت إشعار للطلاب والمدرسين أو تعمل إعلان في المنصة في أي وقت."],
  [".nz-x-metrics", "نظرة عامة", "أرقام المنصة الحقيقية في لمحة واحدة."],
];

export function OwnerTourButton() {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    document.querySelectorAll(".nz-x-hl").forEach((el) => el.classList.remove("nz-x-hl"));
    if (step === null) return;
    const target = document.querySelector(STEPS[step][0]);
    if (target) {
      target.classList.add("nz-x-hl");
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    return () => {
      document.querySelectorAll(".nz-x-hl").forEach((el) => el.classList.remove("nz-x-hl"));
    };
  }, [step]);

  return (
    <>
      <button type="button" className="nz-x-ghost" onClick={() => setStep(0)}>
        <DemoIcon name="map" size={18} /> جولة المالك
      </button>
      {step !== null ? (
        <div className="nz-x-tour" role="dialog" aria-label="جولة تعريفية">
          <span className="nz-x-pill amber">
            جولة تعريفية — خطوة {step + 1} من {STEPS.length}
          </span>
          <h3>{STEPS[step][1]}</h3>
          <p>{STEPS[step][2]}</p>
          <div className="rowb">
            {step > 0 ? (
              <button type="button" className="nz-x-ghost" onClick={() => setStep(step - 1)}>
                رجوع
              </button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <button type="button" className="nz-x-btn sm" onClick={() => setStep(step + 1)}>
                التالي
              </button>
            ) : (
              <button type="button" className="nz-x-btn sm" onClick={() => setStep(null)}>
                تمام، فهمت
              </button>
            )}
            <button type="button" className="nz-x-ghost" onClick={() => setStep(null)}>
              تخطي الجولة
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
