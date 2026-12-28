"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SectionCard } from "@/components/dashboard/TeacherUI";
import ModalPortal from "@/components/ModalPortal";

/**
 * جلسة المدرس: دائمة على الجهاز لحد ما يخرج بنفسه.
 * الخروج في الإعدادات وبتأكيد، ينهي الجلسة الحقيقية ويرجع للاندنج،
 * وتبديل الحساب ينهي الجلسة ويفتح تسجيل الدخول.
 */
export default function TeacherSignOut({ userName }: { userName: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<"logout" | "switch" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirming) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setConfirming(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirming, busy]);

  async function finish(mode: "logout" | "switch") {
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      router.replace(mode === "logout" ? "/?explore=1" : "/login");
      router.refresh();
    } catch {
      setError("مقدرناش ننهي الجلسة. جرّب تاني.");
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="الجلسة وتسجيل الخروج"
      subtitle="جلستك دائمة على الجهاز ده لحد ما تخرج بنفسك"
      icon="shield"
      tone="navy"
      bodyClassName="space-y-4 p-4 sm:p-5"
    >
      <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
        إنت داخل دلوقتي بحساب <strong className="text-[light-dark(#0a1e46,#f2f6ff)]">{userName}</strong>. الجلسة بتفضل شغالة
        على الجهاز ده ومش هتطلب دخول كل مرة. لو الجهاز مش بتاعك، اخرج قبل ما تسيبه.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="nz-ghost-btn px-4"
          onClick={() => setConfirming("switch")}
        >
          <DemoIcon name="restart" size={16} aria-hidden="true" />
          تبديل الحساب
        </button>
        <button
          type="button"
          className="nz-btn nz-sm !bg-[#c22a4a] px-4 shadow-[0_4px_0_#7f1d1d] transition-transform active:translate-y-1 active:shadow-none"
          onClick={() => setConfirming("logout")}
        >
          <DemoIcon name="logout" size={16} aria-hidden="true" />
          تسجيل الخروج
        </button>
      </div>
      {error ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">
          {error}
        </p>
      ) : null}

      {confirming ? (
        <ModalPortal scopeClass="nz-teacher" onClose={() => !busy && setConfirming(null)}>
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-label="تأكيد الخروج">
          <button
            type="button"
            aria-label="إلغاء"
            className="absolute inset-0 bg-[#0c1a36]/60"
            onClick={() => !busy && setConfirming(null)}
          />
          <div className="modal relative">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {confirming === "logout" ? "تخرج من نظملي؟" : "تبدّل الحساب؟"}
                </h2>
                <p className="mt-1.5 text-sm leading-7 text-[light-dark(#5d6d8c,#a9b8d2)]">
                  {confirming === "logout"
                    ? "هننهي جلستك على الجهاز ده ونرجعك للصفحة الرئيسية. بياناتك وطلابك محفوظين زي ما هما."
                    : "هننهي جلسة الحساب الحالي ونفتح تسجيل الدخول عشان تدخل بحساب تاني."}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(null)}
                aria-label="إلغاء"
                className="flex size-11 shrink-0 items-center justify-center rounded-[12px] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-[light-dark(#f5f8fd,#16243f)] hover:text-[light-dark(#0a1e46,#f2f6ff)] disabled:opacity-50"
              >
                <DemoIcon name="x" size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void finish(confirming)}
                className="nz-btn nz-sm !bg-[#c22a4a] flex-1 px-4 shadow-[0_4px_0_#7f1d1d] transition-transform active:translate-y-1 active:shadow-none disabled:opacity-60"
              >
                {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : <DemoIcon name="logout" size={16} aria-hidden="true" />}
                {busy ? "بيخرج..." : confirming === "logout" ? "أيوه، اخرج" : "أيوه، بدّل الحساب"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(null)}
                className="nz-ghost-btn flex-1 px-4"
              >
                لا، خليك داخل
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </SectionCard>
  );
}
