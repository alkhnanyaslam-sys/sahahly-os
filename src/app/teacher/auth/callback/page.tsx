"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { DemoIcon } from "@/components/AuthShell";

/**
 * ردّ دخول Google للمدرس: اختيار الحساب في Google وبس — تبادل
 * كود OAuth بجلسة Supabase، إكمال بيانات المدرس لو حساب جديد
 * (اسم/مادة/هاتف)، ثم اللوحة على طول. بلا كود تحقق ولا كلمة سر.
 */
type Phase = "loading" | "profile" | "error";

function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    router.replace("/dashboard");
    router.refresh();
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

  async function completeProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await callApi({ action: "complete", name, subject, phone });
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "مقدرناش نعمل حساب المدرس.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      audience="teacher"
      step={0}
      previewName={name}
      bubble="أهلًا يا أستاذنا! أنا «نُظمي»… هوريك إزاي المنصة هتنظم شغلك كله."
    >
      {phase === "loading" ? (
        <div style={{ padding: "2rem 0", textAlign: "center" }} role="status" aria-live="polite">
          <Loader2 size={28} className="animate-spin" aria-hidden="true" />
          <p className="small muted" style={{ marginTop: ".7rem" }}>
            بنكمّل دخول Google وبنجهّز حساب المدرس…
          </p>
        </div>
      ) : phase === "error" ? (
        <div>
          <p role="alert" className="warn-strip">
            {error}
          </p>
          <div className="ob-nav">
            <Link href="/login" className="btn violet">
              الدخول بالبريد
            </Link>
            <Link href="/signup" className="btn line">
              اعمل حساب مدرس
            </Link>
          </div>
        </div>
      ) : phase === "profile" ? (
        <>
          <h1>أهلًا بيك في نظملي</h1>
          <p className="sub">
            حساب Google جاهز{email ? <> على <b dir="ltr">{email}</b></> : null}. كمّل
            بيانات المدرس وادخل لوحتك على طول.
          </p>
          <form onSubmit={completeProfile} noValidate>
            <div className="field">
              <label htmlFor="gt-name">الاسم بالكامل</label>
              <input
                id="gt-name"
                autoComplete="name"
                placeholder="مثال: أستاذ محمد الشاذلي"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={busy}
                required
              />
            </div>
            <div className="frow">
              <div className="field">
                <label htmlFor="gt-subject">المادة</label>
                <input
                  id="gt-subject"
                  placeholder="مثال: الرياضيات"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={busy}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="gt-phone">رقم الهاتف</label>
                <input
                  id="gt-phone"
                  type="tel"
                  dir="ltr"
                  style={{ textAlign: "left" }}
                  autoComplete="tel"
                  placeholder="01012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={busy}
                  required
                />
              </div>
            </div>
            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}
            <div className="ob-nav">
              <button type="submit" className="btn block violet" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيعمل الحساب وبيبعت الكود…
                  </>
                ) : (
                  "إنشاء الحساب ←"
                )}
              </button>
            </div>
          </form>
        </>
      ) : (
        <div style={{ padding: "2rem 0", textAlign: "center" }} role="status" aria-live="polite">
          <Loader2 size={28} className="animate-spin" aria-hidden="true" />
          <p className="small muted" style={{ marginTop: ".7rem" }}>
            بنفتح لوحتك…
          </p>
        </div>
      )}
    </AuthShell>
  );
}

export default function TeacherGoogleCallbackPage() {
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
