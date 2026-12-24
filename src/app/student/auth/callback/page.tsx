"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { DemoIcon } from "@/components/AuthShell";
import CodeBoxes from "@/components/CodeBoxes";
import SetPasswordStep from "@/components/SetPasswordStep";

/**
 * ردّ دخول Google: تبادل كود OAuth بجلسة Supabase، ثم خطوة كود البريد
 * (نفس آلية كود التسجيل) قبل فتح أي قسم. بعد الكود: ملف مكتمل يدخل
 * لوحته، وملف ناقص أو حساب جديد يروح التأهيل «ابدأ التعلم».
 */
function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [phase, setPhase] = useState<"loading" | "code" | "password" | "error">("loading");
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

  async function goNext() {
    const profileResponse = await fetch("/api/student/profile", {
      signal: AbortSignal.timeout(20_000),
    });
    const profile = (await profileResponse.json().catch(() => ({}))) as {
      complete?: boolean;
    };
    router.replace(profile.complete ? "/student" : "/student/onboarding");
    router.refresh();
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
      // زي الديمو: بعد كود التحقق تعيين كلمة سر لو الحساب لسه
      // مالوش كلمة سر (دخول Google أول مرة)، عشان يقدر يدخل
      // بالبريد كمان. اللي عنده كلمة سر بيكمل على طول.
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const hasPassword =
        user?.user_metadata?.password_set === true ||
        (user?.identities ?? []).some((i) => i.provider === "email");
      if (!hasPassword) {
        setPhase("password");
        setBusy(false);
        return;
      }
      await goNext();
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
    <AuthShell
      audience="student"
      step={1}
      bubble="خطوة صغيرة عشان نتأكد إن البريد بتاعك فعلًا."
    >
      {phase === "loading" ? (
        <div style={{ padding: "2rem 0", textAlign: "center" }} role="status" aria-live="polite">
          <Loader2 size={28} className="animate-spin" aria-hidden="true" />
          <p className="small muted" style={{ marginTop: ".7rem" }}>
            بنكمّل دخول Google وبنبعت كود التأكيد على بريدك…
          </p>
        </div>
      ) : phase === "error" ? (
        <div>
          <p role="alert" className="warn-strip">
            {error}
          </p>
          <div className="ob-nav">
            <Link href="/student/login" className="btn">
              الدخول بالبريد
            </Link>
            <Link href="/student/signup" className="btn line">
              اعمل حساب طالب
            </Link>
          </div>
        </div>
      ) : phase === "password" ? (
        <SetPasswordStep email={email} onDone={() => void goNext()} />
      ) : (
        <div>
          <div className="mail-ic">
            <DemoIcon name="mail" />
          </div>
          <h1 style={{ textAlign: "center" }}>
            كود التحقق وصل برضه <DemoIcon name="shield" />
          </h1>
          <p className="sub" style={{ textAlign: "center" }}>
            حتى مع الدخول بجوجل، بعتنا كود تحقق من 6 أرقام إلى{" "}
            <b dir="ltr">{email}</b>
          </p>
          <form onSubmit={confirm} noValidate>
            <CodeBoxes code={code} onChange={setCode} disabled={busy} autoFocus />
            <p className="small muted" style={{ textAlign: "center" }}>
              مالقيتش الرسالة؟ بص في مجلد الرسائل غير المرغوب فيها (Spam أو Junk).
            </p>
            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}
            <div className="ob-nav">
              <button type="submit" className="btn teal block" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيتأكد…
                  </>
                ) : (
                  "تأكيد الكود وكمّل ←"
                )}
              </button>
            </div>
          </form>
          <p className="small muted" style={{ textAlign: "center", marginTop: ".9rem" }}>
            ما وصلكش؟{" "}
            <button
              type="button"
              onClick={() => void resend()}
              disabled={busy || resendIn > 0}
              style={{ color: "var(--blue)", fontWeight: 700, minHeight: 0 }}
            >
              {resendIn > 0 ? `ابعت كود جديد بعد ${resendIn} ثانية` : "ابعت كود جديد"}
            </button>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

export default function StudentGoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="nz-auth" aria-busy="true">
          <div className="ob-bg">
            <div className="ob-wrap" style={{ textAlign: "center", paddingTop: "4rem" }}>
              <Loader2 size={28} className="animate-spin" aria-hidden="true" />
              <span className="sr-only">بيحمّل…</span>
            </div>
          </div>
        </main>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
