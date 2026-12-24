"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * خروج الطالب بتأكيد.
 *
 * الضغط على «خروج» بيفتح مودال من تصميم المنصة (مش window.confirm، لأن
 * متصفحات التطبيقات بتقفل نافذة المتصفح دي)، ومحدش بيخرج من غير ما يقول «نعم».
 */
export default function StudentSignOut({ label = "خروج" }: { label?: string }) {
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
      <button
        type="button"
        onClick={() => setAsk(true)}
        disabled={busy}
        className="btn-secondary px-3"
      >
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <LogOut size={16} aria-hidden="true" />
        )}
        {label}
      </button>

      {ask ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-title"
        >
          <div className="modal max-w-sm">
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
                className="btn-danger w-full px-5"
              >
                {busy ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut size={16} aria-hidden="true" />
                )}
                نعم، اخرج
              </button>
              <button
                type="button"
                onClick={() => setAsk(false)}
                className="btn-secondary w-full px-5"
              >
                لا، رجّعني
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
