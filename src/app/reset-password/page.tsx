"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, newPasswordSchema } from "@/lib/validation";
import BrandMark from "@/components/BrandMark";
import { siteConfig } from "@/config/site";
import ThemeToggle from "@/components/ThemeToggle";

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
      await consumeLink();
      if (cancelled) return;
      // رابط البريد قد يصل بصيغة تُعالَج في المتصفح، فنمنحها فرصة قصيرة قبل الحكم.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { data } = await supabase.auth.getUser();
        if (cancelled) return;
        if (data.user) {
          setStage("ready");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      if (!cancelled) setStage("no-session");
    }

    void check();
    return () => {
      cancelled = true;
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
      await supabase.auth.signOut();
      router.replace(loginPath);
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  return (
    <main className="entry-hero flex min-h-[calc(100vh-10rem)] items-center justify-center px-4 py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="flex min-h-11 items-center gap-2 text-primary-deep">
            <span className="brand-chip-lg">
              <BrandMark className="h-[22px] w-[22px]" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-lg font-extrabold text-ink">{siteConfig.nameAr}</span>
              <span dir="ltr" lang="en" className="mt-1 font-latin text-[10px] font-semibold uppercase tracking-[0.24em] text-ink-muted">
                {siteConfig.name}
              </span>
            </span>
          </Link>
          <ThemeToggle className="min-h-11 px-3" />
        </div>

        <h1 className="mt-6 text-center text-2xl font-bold text-ink">كلمة سر جديدة</h1>

        {stage === "checking" ? (
          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-ink-muted" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            بيتأكد من الرابط...
          </p>
        ) : null}

        {stage === "no-session" ? (
          <div className="mt-6 space-y-4">
            <p
              role="alert"
              className="alert-error"
            >
              {linkExpired
                ? "اللينك ده انتهت مدته أو اتستخدم قبل كده. اطلب لينك جديد."
                : "مفيش جلسة مفتوحة من اللينك ده. اطلب لينك جديد وافتحه من نفس المتصفح."}
            </p>
            <Link href="/forgot-password" className="btn-primary w-full py-3">
              اطلب رابطًا جديدًا
            </Link>
          </div>
        ) : null}

        {stage === "ready" ? (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="password" className="label">
                كلمة السر الجديدة
              </label>
              <input
                id="password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                className="input text-left"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={loading}
                required
              />
              <p className="field-hint">8 حروف على الأقل.</p>
            </div>

            <div>
              <label htmlFor="confirm-password" className="label">
                تأكيد كلمة السر
              </label>
              <input
                id="confirm-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                className="input text-left"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={loading}
                required
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="alert-error"
              >
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn-primary w-full py-3" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  بيتحفظ...
                </>
              ) : (
                "احفظ كلمة السر الجديدة"
              )}
            </button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
