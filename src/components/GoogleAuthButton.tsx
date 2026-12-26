"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DemoSpinner } from "@/components/DemoIcon";

/**
 * زر Google بسيط بشكل الديمو (google-btn + حرف G المتدرج):
 * ضغطة واحدة تفتح اختيار حساب Google لصاحب الحساب فيختار
 * حسابه وبس — بلا كود تحقق ولا تعيين كلمة سر بعد Google.
 * لو مزوّد Google مش مفعّل في Supabase Auth، الحالة الصادقة
 * بتظهر وبتوجّه للبريد — مفيش نجاح وهمي.
 */
export default function GoogleAuthButton({
  label = "المتابعة بجوجل",
  audience = "student",
}: {
  label?: string;
  audience?: "student" | "teacher";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const callback =
        audience === "teacher" ? "/teacher/auth/callback" : "/student/auth/callback";
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}${callback}`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (oauthError) {
        setError(
          "دخول Google لسه مش مفعّل على المنصة. كمّل ببريدك وكلمة السر، وحسابك هيشتغل عادي."
        );
        setBusy(false);
      }
      // من غير خطأ المتصفح بيتنقل لصفحة Google، فالزر يفضل في حالة تحميل.
    } catch {
      setError(
        "دخول Google مش متاح دلوقتي. كمّل ببريدك وكلمة السر، وحسابك هيشتغل عادي."
      );
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void start()} disabled={busy} className="google-btn">
        {busy ? (
          <DemoSpinner size={18} />
        ) : (
          <span className="g">G</span>
        )}
        {busy ? "بيحوّلك لـGoogle…" : label}
      </button>
      {error ? (
        <p role="alert" className="warn-strip">
          {error}
        </p>
      ) : null}
    </div>
  );
}
