"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import { AuthSteps, ExplorerMark } from "@/components/ExplorerPath";

/**
 * ردّ دخول Google: تبادل كود OAuth بجلسة Supabase، ثم خطوة كود البريد
 * (نفس آلية كود التسجيل) قبل فتح أي قسم. بعد الكود: ملف مكتمل يدخل
 * لوحته، وملف ناقص أو حساب جديد يروح التأهيل «ابدأ التعلم».
 */
function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [phase, setPhase] = useState<"loading" | "code" | "error">("loading");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  async function startCode() {
    const response = await fetch("/api/student/google-verify", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      email?: string;
      verify_token?: string;
    };
    if (!response.ok || !body.verify_token) {
      throw new Error(body.error ?? "مقدرناش نبعت كود التأكيد على بريدك.");
    }
    setEmail(body.email ?? "");
    setToken(body.verify_token);
    setPhase("code");
    setResendIn(60);
  }

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const oauthError =
          searchParams.get("error_description") ?? searchParams.get("error");
        if (oauthError) {
          throw new Error(
            "دخول Google ما كمّلش. لو المزوّد لسه مش مفعّل على المنصة، ادخل ببريدك وكلمة السر."
          );
        }
        const supabase = createClient();
        const authCode = searchParams.get("code");
        if (authCode) {
          const { error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(authCode);
          if (exchangeError) {
            throw new Error("رابط دخول Google انتهى أو اتستخدم. جرّب تدخل تاني.");
          }
        }
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("مفيش جلسة Google قائمة. سجّل دخول من صفحة الدخول.");
        }
        await startCode();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "مقدرناش نكمّل دخول Google."
        );
        setPhase("error");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => setResendIn((n) => Math.max(n - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("اكتب الكود 6 أرقام.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/student/google-verify", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", token, code: code.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(body.error ?? "الكود مش مظبوط. جرّب تاني.");
        setBusy(false);
        return;
      }
      const profileResponse = await fetch("/api/student/profile", {
        signal: AbortSignal.timeout(20_000),
      });
      const profile = (await profileResponse.json().catch(() => ({}))) as {
        complete?: boolean;
      };
      router.replace(profile.complete ? "/student" : "/student/onboarding");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || resendIn > 0) return;
    setBusy(true);
    setError(null);
    try {
      await startCode();
    } catch (err) {
      setError(err instanceof Error ? err.message : "مقدرناش نبعت كود جديد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="entry-hero"><div className="shell-narrow flex min-h-[calc(100vh-10rem)] flex-col justify-center py-10">
      <Link href="/" className="mb-6 flex min-h-11 items-center justify-center gap-2.5">
        <span className="brand-chip">
          <BrandMark className="h-[20px] w-[20px]" />
        </span>
        <BrandLockup />
      </Link>

      <div className="card p-5 sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <ExplorerMark className="anim-float h-16 w-16 shrink-0" />
          <AuthSteps steps={["الحساب", "تأكيد البريد", "صفك وشعبتك"]} current={1} className="min-w-0 flex-1" />
        </div>
        {phase === "loading" ? (
          <div className="py-8 text-center" role="status" aria-live="polite">
            <Loader2 size={28} className="mx-auto animate-spin text-ink-muted" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-ink">
              بنكمّل دخول Google وبنبعت كود التأكيد على بريدك…
            </p>
          </div>
        ) : phase === "error" ? (
          <div className="py-4 text-center">
            <p role="alert" className="alert-error text-start">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/student/login" className="btn-primary px-5">
                الدخول بالبريد
              </Link>
              <Link href="/student/signup" className="btn-secondary px-5">
                اعمل حساب طالب
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-muted px-4 py-3">
              <MailCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-ink" />
              <div className="text-sm leading-7 text-ink-soft">
                <p className="font-semibold text-ink">بعتنا كود 6 أرقام على بريدك</p>
                {email ? (
                  <p dir="ltr" className="text-left text-xs font-semibold text-ink">
                    {email}
                  </p>
                ) : null}
                <p>دخول Google بيكمّل بعد ما تدخل الكود، عشان نتأكد إن البريد بتاعك.</p>
              </div>
            </div>
            <form onSubmit={confirm} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="google-code" className="label">
                  كود التأكيد
                </label>
                <input
                  id="google-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="input text-center text-2xl font-bold tracking-[0.6em]"
                  placeholder="••••••"
                  disabled={busy}
                  autoFocus
                />
              </div>
              <p className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs leading-6 text-ink-soft">
                مالقيتش الرسالة؟ بص في مجلد الرسائل غير المرغوب فيها (Spam أو Junk).
              </p>
              {error ? (
                <p role="alert" className="alert-error">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              ) : null}
              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيتأكد…
                  </>
                ) : (
                  "تأكيد والدخول لنظملي"
                )}
              </button>
              <button
                type="button"
                onClick={() => void resend()}
                disabled={busy || resendIn > 0}
                className="btn-secondary w-full"
              >
                {resendIn > 0 ? `ابعت كود جديد بعد ${resendIn} ثانية` : "ابعت كود جديد"}
              </button>
            </form>
          </>
        )}
      </div>
      </div>
    </main>
  );
}

export default function StudentGoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-lg px-4 py-10" aria-busy="true">
          <div className="skeleton h-40 w-full" />
          <span className="sr-only">بيحمّل…</span>
        </main>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
