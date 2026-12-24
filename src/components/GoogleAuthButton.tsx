"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * زر Google بشكل الديمو الحرفي (google-btn + حرف G المتدرج)،
 * مربوط بـ Supabase OAuth الحقيقي وبعده خطوة كود البريد.
 * لو مزوّد Google مش مفعّل في Supabase Auth، الحالة الصادقة
 * بتظهر بنفس لغة الديمو وبتوجّه للبريد — مفيش نجاح وهمي.
 */
export default function GoogleAuthButton({
  label = "المتابعة بجوجل",
  audience = "student",
  note = true,
}: {
  label?: string;
  audience?: "student" | "teacher";
  note?: boolean;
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
      <button type="button" onClick={() => void start()} disabled={busy} className="google-btn">
        {busy ? (
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        ) : (
          <span className="g">G</span>
        )}
        {busy ? "بيحوّلك لـGoogle…" : label}
      </button>
      {note ? (
        <p className="small muted" style={{ textAlign: "center", marginTop: ".55rem" }}>
          حتى مع جوجل هيوصلك كود تحقق على بريدك، وبعدها تعيّن كلمة سر.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="warn-strip">
          {error}
        </p>
      ) : null}
    </div>
  );
}
