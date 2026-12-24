"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell from "@/components/AuthShell";

/**
 * ردّ دخول Google للمدرس: تبادل كود OAuth بجلسة Supabase، إكمال
 * بيانات المدرس لو حساب جديد (اسم/مادة/هاتف)، ثم كود البريد
 * قبل فتح اللوحة — نفس آلية كود التسجيل الحالية.
 */
type Phase = "loading" | "profile" | "code" | "error";

function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [phone, setPhone] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  async function callApi(payload: Record<string, unknown>) {
    const response = await fetch("/api/auth/google-teacher", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      email?: string;
      name?: string;
      needs_profile?: boolean;
      verify_token?: string;
    };
    if (!response.ok) throw new Error(body.error ?? "مقدرناش نكمّل دخول Google.");
    return body;
  }

  async function start() {
    const body = await callApi({ action: "start" });
    setEmail(body.email ?? "");
    if (body.needs_profile) {
      setName(body.name ?? "");
      setPhase("profile");
      return;
    }
    setToken(body.verify_token ?? null);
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
        await start();
      } catch (err) {
        setError(err instanceof Error ? err.message : "مقدرناش نكمّل دخول Google.");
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

  async function completeProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = await callApi({ action: "complete", name, subject, phone });
      setEmail(body.email ?? email);
      setToken(body.verify_token ?? null);
      setPhase("code");
      setResendIn(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "مقدرناش نعمل حساب المدرس.");
    } finally {
      setBusy(false);
    }
  }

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
      await callApi({ action: "confirm", token, code: code.trim() });
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "الكود مش مظبوط. جرّب تاني.");
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || resendIn > 0) return;
    setBusy(true);
    setError(null);
    try {
      await start();
    } catch (err) {
      setError(err instanceof Error ? err.message : "مقدرناش نبعت كود جديد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      audience="teacher"
      title="كمّل دخولك بـGoogle"
      subtitle="خطوة أخيرة قبل ما لوحتك تفتح."
      step={phase === "profile" ? 0 : 1}
    >
      <div className="mt-6">
        {phase === "loading" ? (
          <div className="py-8 text-center" role="status" aria-live="polite">
            <Loader2 size={28} className="mx-auto animate-spin text-ink-muted" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-ink">
              بنكمّل دخول Google وبنجهّز حساب المدرس…
            </p>
          </div>
        ) : phase === "error" ? (
          <div className="py-4 text-center">
            <p role="alert" className="alert-error text-start">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/login" className="btn-primary px-5">الدخول بالبريد</Link>
              <Link href="/signup" className="btn-secondary px-5">اعمل حساب مدرس</Link>
            </div>
          </div>
        ) : phase === "profile" ? (
          <form onSubmit={completeProfile} className="space-y-4" noValidate>
            <p className="alert-info">
              حساب Google جاهز{email ? <> على <span dir="ltr" className="font-latin">{email}</span></> : null}.
              كمّل بيانات المدرس وبعدها هنبعت كود تأكيد على بريدك.
            </p>
            <div>
              <label htmlFor="gt-name" className="label">الاسم</label>
              <input id="gt-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} disabled={busy} required />
            </div>
            <div>
              <label htmlFor="gt-subject" className="label">المادة</label>
              <input id="gt-subject" className="input" placeholder="مثال: الرياضيات" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy} required />
            </div>
            <div>
              <label htmlFor="gt-phone" className="label">رقم الهاتف</label>
              <input id="gt-phone" type="tel" dir="ltr" autoComplete="tel" className="input text-left" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} required />
            </div>
            {error ? (
              <p role="alert" className="alert-error">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}
            <button type="submit" className="btn-accent w-full py-3 text-base" disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              إنشاء حساب المدرس وإرسال الكود
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-card border border-primary-soft bg-primary-soft px-4 py-3">
              <MailCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-primary-deep" />
              <div className="text-sm leading-7 text-ink-soft">
                <p className="font-semibold text-ink">بعتنا كود 6 أرقام على بريدك</p>
                {email ? (
                  <p dir="ltr" className="text-left font-latin text-xs font-semibold text-primary-deep">{email}</p>
                ) : null}
                <p>دخول Google بيكمّل بعد ما تدخل الكود، عشان نتأكد إن البريد بتاعك.</p>
              </div>
            </div>
            <form onSubmit={confirm} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="gt-code" className="label">كود التأكيد</label>
                <input
                  id="gt-code"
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
              <p className="rounded-card border border-line bg-surface-muted px-3 py-2 text-xs leading-6 text-ink-soft">
                مالقيتش الرسالة؟ بص في مجلد الرسائل غير المرغوب فيها (Spam أو Junk).
              </p>
              {error ? (
                <p role="alert" className="alert-error">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              ) : null}
              <button type="submit" className="btn-accent w-full py-3" disabled={busy}>
                {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
                تأكيد والدخول للوحتي
              </button>
              <button type="button" onClick={() => void resend()} disabled={busy || resendIn > 0} className="btn-secondary w-full">
                {resendIn > 0 ? `ابعت كود جديد بعد ${resendIn} ثانية` : "ابعت كود جديد"}
              </button>
            </form>
          </>
        )}
      </div>
    </AuthShell>
  );
}

export default function TeacherGoogleCallbackPage() {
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
