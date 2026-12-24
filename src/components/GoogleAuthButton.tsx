"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * دخول/تسجيل Google عبر Supabase OAuth للطالب والمدرس، وبعده خطوة
 * كود البريد الحالية في صفحة الرد الخاصة بكل بوابة. لو مزوّد
 * Google مش مفعّل في إعدادات Supabase Auth، الزر بيقول كده صراحة
 * وبيوجّه للبريد — مفيش نجاح وهمي.
 */
export default function GoogleAuthButton({
  label = "المتابعة بحساب Google",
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
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        className="btn-secondary min-h-12 w-full text-base"
      >
        {busy ? (
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.6z" />
            <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5L1.3 17.3C3.3 21.3 7.3 24 12 24z" />
            <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.7C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l3.9-2.9z" />
            <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l3.9 2.9c.9-2.9 3.6-4.9 6.8-4.9z" />
          </svg>
        )}
        {busy ? "بيحوّلك لـGoogle…" : label}
      </button>
      <p className="mt-1.5 text-center text-caption leading-5 text-ink-muted">
        بعد Google هنبعت كود تأكيد على بريدك وندخّله مرة واحدة.
      </p>
      {error ? (
        <p role="alert" className="alert-warning mt-2">
          {error}
        </p>
      ) : null}
    </div>
  );
}
