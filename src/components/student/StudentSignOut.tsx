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
export default function StudentSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/student/login");
      router.refresh();
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAsk(true)}
        disabled={busy}
        className="btn-secondary px-3 py-2"
      >
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <LogOut size={16} aria-hidden="true" />
        )}
        خروج
      </button>

      {ask ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 px-4 pb-6 sm:items-center sm:pb-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-title"
        >
          <div className="w-full max-w-sm rounded-card border border-line bg-white p-5 shadow-pop">
            <h2 id="signout-title" className="text-lg font-extrabold text-ink">
              تخرج من الحساب؟
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              هترجع لصفحة الدخول، وهتحتاج تكتب إيميلك وكلمة السر تاني عشان تكمّل مذاكرة.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setAsk(false);
                  void handleSignOut();
                }}
                disabled={busy}
                className="tap w-full justify-center rounded-control bg-danger-600 px-5 py-2.5 text-sm font-bold text-white"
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
                className="tap w-full justify-center rounded-control border border-line bg-white px-5 py-2.5 text-sm font-bold text-ink-soft"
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
