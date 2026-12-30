"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, newPasswordSchema } from "@/lib/validation";
import AuthShell, { DemoIcon } from "@/components/AuthShell";
import { DemoSpinner } from "@/components/DemoIcon";
import PasswordStrength from "@/components/PasswordStrength";

type Stage = "checking" | "ready" | "no-session";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // لينك قديم أو منتهي: نقولها بصراحة بدل «مفيش جلسة» الغامضة.
  const [linkExpired, setLinkExpired] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    /**
     * قالب الإيميل الافتراضي في Supabase (خطة مجانية) بيرجّع التوكن في الهاش
     * (`#access_token=...&type=recovery`) مش بمسار `/auth/confirm`. فبنتعامل مع
     * الشكلين هنا: الهاش (implicit) والكود (PKCE)، والمسار القديم ما اتلمسش.
     */
    async function consumeLink(): Promise<boolean> {
      const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
      if (hash) {
        const params = new URLSearchParams(hash);
        const accessToken = params.get("access_token");
        const refreshToken = params.get("refresh_token");
        const errorCode = params.get("error_code") ?? params.get("error");
        if (errorCode) {
          setLinkExpired(true);
          window.history.replaceState({}, "", window.location.pathname);
          return false;
        }
        if (accessToken && refreshToken) {
          // توكنات الهاش ما تتقبلش إلا لو نوعها recovery صراحة: رابط
          // تأكيد بريد أو دخول سحري كان بيبدّل الجلسة لهوية تانية ويفتح
          // تغيير كلمة سرها من غير كلمتها الحالية.
          if (params.get("type") !== "recovery") {
            setLinkExpired(true);
            window.history.replaceState({}, "", window.location.pathname);
            return false;
          }
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          window.history.replaceState({}, "", window.location.pathname);
          return !sessionError;
        }
      }

      const code = new URLSearchParams(window.location.search).get("code");
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        window.history.replaceState({}, "", window.location.pathname);
        return !exchangeError;
      }

      return false;
    }

    async function check() {
      // النموذج بيفتح بس بإثبات استرداد: رابط استُهلك في الزيارة دي
      // (هاش recovery أو كود PKCE)، أو إثبات موقّع من /auth/confirm بعد
      // تحققه من الرابط. جلسة قائمة لوحدها مش إثبات — وإلا أي حد على
      // متصفح مفتوح يبدّل كلمة السر من غير الحالية.
      let proven = await consumeLink();
      if (cancelled) return;
      if (!proven) {
        try {
          const proofResponse = await fetch("/api/auth/recovery-session", {
            cache: "no-store",
          });
          proven = proofResponse.ok;
        } catch {
          proven = false;
        }
      }
      if (cancelled) return;
      if (!proven) {
        setStage("no-session");
        return;
      }
      // رابط البريد قد يصل بصيغة تُعالَج في المتصفح، فنمنحها فرصة قصيرة قبل الحكم.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { data } = await supabase.auth.getUser();
        if (cancelled) return;
        if (data.user) {
          setEmail(data.user.email ?? "");
          setStage("ready");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      if (!cancelled) setStage("no-session");
    }

    void check();
    // لو الشبكة أو جلسة الاسترداد علّقت، ما نسيبش الطالب قدام «بيتأكد» للأبد.
    const timeout = window.setTimeout(() => {
      if (!cancelled) setStage((current) => (current === "checking" ? "no-session" : current));
    }, 12_000);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = newPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(firstZodError(parsed.error));
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });

      if (updateError) {
        setError(
          updateError.message.toLowerCase().includes("should be different")
            ? "كلمة السر الجديدة لازم تكون مختلفة عن القديمة."
            : "مقدرناش نغيّر كلمة السر. اطلب رابط جديد وجرّب تاني."
        );
        setLoading(false);
        return;
      }

      // نرجّعه لبوابته هو: الطالب كان بيروح لبوابة المدرس بعد تغيير
      // كلمة السر فيتلف ويفتكر إن كلمته الجديدة مرفوضة. الخروج هنا
      // شامل عن قصد: تغيير كلمة السر بيقفل الجلسات التانية.
      const { data: userData } = await supabase.auth.getUser();
      let loginPath = "/login?reset=1";
      if (userData.user) {
        const { data: profile } = await supabase
          .from("student_profiles")
          .select("user_id")
          .eq("user_id", userData.user.id)
          .maybeSingle();
        if (profile) loginPath = "/student/login?reset=1";
      }
      // كوكي بوابة الإدارة httpOnly وبيعيش 90 يوم منزلق: تغيير كلمة
      // السر (غالبًا ردًّا على اشتباه اختراق) لازم يلغيه هو كمان،
      // ومسار خروج المالك هو اللي بيمسحه من السيرفر.
      await fetch("/api/owner/logout", { method: "POST" }).catch(() => null);
      await fetch("/api/auth/recovery-session", { method: "DELETE" }).catch(() => null);
      await supabase.auth.signOut();
      router.replace(loginPath);
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  return (
    <AuthShell
      audience="student"
      switchMode="login"
      showSteps={false}
      heroTitle={
        <h1>
          كلمة سر جديدة، وكمّل <span className="hl">رحلتك</span>
        </h1>
      }
      heroText="عيّن كلمة سر جديدة لحسابك وارجع ادخل بيها على طول."
      bubble="خطوة صغيرة عشان نتأكد إن البريد بتاعك فعلًا."
    >
      <h1>
        <DemoIcon name="lock" /> تغيير كلمة السر
      </h1>
      {email ? (
        <p className="muted small" style={{ marginBottom: ".4rem" }}>
          البريد المسجل: <b dir="ltr">{email}</b>{" "}
          <span className="pill green">✓ موثق</span>
        </p>
      ) : null}
      <p className="muted small" style={{ marginBottom: "1rem" }}>
        عيّن كلمة سر جديدة عشان تقدر تدخل بالبريد على طول.
      </p>

      <noscript>
        <p role="alert" className="warn-strip">
          تغيير كلمة السر محتاج JavaScript شغال في المتصفح. فعّله وافتح رابط الاسترداد تاني، أو اطلب رابطًا جديدًا.
        </p>
        <div className="ob-nav">
          <Link href="/forgot-password" className="btn block">
            اطلب رابطًا جديدًا
          </Link>
        </div>
      </noscript>

      {stage === "checking" ? (
        <p
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: ".5rem", padding: "1.5rem 0" }}
          className="muted small"
          role="status"
        >
          <DemoSpinner size={16} />
          بيتأكد من الرابط...
        </p>
      ) : null}

      {stage === "no-session" ? (
        <div>
          <p role="alert" className="warn-strip">
            {linkExpired
              ? "اللينك ده انتهت مدته أو اتستخدم قبل كده. اطلب لينك جديد."
              : "تغيير كلمة السر من هنا محتاج لينك استرداد جديد يوصلك على بريدك. اطلب لينك وافتحه من نفس المتصفح."}
          </p>
          <div className="ob-nav">
            <Link href="/forgot-password" className="btn block">
              اطلب رابطًا جديدًا
            </Link>
          </div>
        </div>
      ) : null}

      {stage === "ready" ? (
        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="password">كلمة السر الجديدة (8 حروف على الأقل)</label>
            <input
              id="password"
              type={showPass ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={loading}
              required
              aria-describedby="reset-password-strength"
            />
            <PasswordStrength password={password} id="reset-password-strength" />
          </div>
          <div className="field">
            <label htmlFor="confirm-password">تأكيد كلمة السر</label>
            <input
              id="confirm-password"
              type={showPass ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              disabled={loading}
              required
            />
          </div>

          {error ? (
            <p role="alert" className="warn-strip">
              {error}
            </p>
          ) : null}

          <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: "1rem" }}>
            <button type="submit" className="btn" disabled={loading}>
              {loading ? (
                <>
                  <DemoSpinner size={16} />
                  بيتحفظ...
                </>
              ) : (
                <>
                  <DemoIcon name="check" /> حفظ كلمة السر
                </>
              )}
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setShowPass((v) => !v)}
            >
              إظهار / إخفاء
            </button>
          </div>
        </form>
      ) : null}
    </AuthShell>
  );
}
