"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";
import { createClient } from "@/lib/supabase/client";
import ModalPortal from "@/components/ModalPortal";

/**
 * خروج الطالب بتأكيد.
 *
 * الضغط على «خروج» بيفتح مودال من تصميم المنصة (مش window.confirm، لأن
 * متصفحات التطبيقات بتقفل نافذة المتصفح دي)، ومحدش بيخرج من غير ما يقول «نعم».
 */
export default function StudentSignOut({ label = "خروج", variant = "button" }: { label?: string; variant?: "button" | "icon" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut({ scope: "local" });
    } finally {
      router.replace("/?explore=1");
      router.refresh();
    }
  }

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setAsk(true)}
          disabled={busy}
          className="icon-btn"
          title="تسجيل الخروج"
          aria-label="تسجيل الخروج"
        >
          <DemoIcon name="arrow" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setAsk(true)}
          disabled={busy}
          className="btn line sm"
        >
          {busy ? (
            <DemoSpinner size={16} />
          ) : (
            <DemoIcon name="logout" size={16} />
          )}
          {label}
        </button>
      )}

      {ask ? (
        <ModalPortal scopeClass="student-exact" onClose={() => !busy && setAsk(false)}>
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-title"
          onClick={() => !busy && setAsk(false)}
        >
          <div className="modal" style={{ width: "min(420px,100%)" }} onClick={(event) => event.stopPropagation()}>
            <h2 id="signout-title" className="text-lg font-extrabold text-ink">
              تخرج من الحساب؟
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              هترجع للصفحة الرئيسية، وجلستك على الجهاز ده هتنتهي. هتحتاج تدخل تاني عشان تكمّل مذاكرة.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setAsk(false);
                  void handleSignOut();
                }}
                disabled={busy}
                className="btn block" style={{ background: "var(--d-rose)", boxShadow: "0 8px 18px -8px rgba(239,93,122,.6)" }}
              >
                {busy ? (
                  <DemoSpinner size={16} />
                ) : (
                  <DemoIcon name="logout" size={16} />
                )}
                نعم، اخرج
              </button>
              <button
                type="button"
                onClick={() => setAsk(false)}
                className="btn line block"
              >
                لا، رجّعني
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
