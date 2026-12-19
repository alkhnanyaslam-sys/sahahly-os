"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  email: string;
  token: string;
  password: string;
  next: string;
  /** زر الصفحة: btn-primary للمدرس و btn-student للطالب. */
  buttonClassName?: string;
}

/**
 * خطوة كود الـ6 أرقام بعد التسجيل: الحساب مش بيشتغل قبلها.
 * بتتحقق من الكود، وبعدها بتسجّل الدخول وتودّيه على صفحته.
 */
export default function VerifyEmailStep({
  email,
  token,
  password,
  next,
  buttonClassName = "btn-primary",
}: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!/^\d{6}$/.test(code.trim())) {
      setError("اكتب الكود 6 أرقام.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, code: code.trim() }),
      });

      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "الكود مش مظبوط. جرّب تاني.");
        setLoading(false);
        return;
      }

      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) {
        router.replace("/login");
        return;
      }

      router.replace(next);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setLoading(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      const response = await fetch("/api/auth/resend-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "مقدرناش نبعت كود جديد. جرّب تاني.");
        setResending(false);
        return;
      }
      setCooldown(60);
      setInfo("بعتنا كود جديد على بريدك.");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="mt-7">
      <div className="flex items-start gap-3 rounded-lg border border-sky-100 bg-sky-50 px-4 py-3">
        <MailCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-sky-700" />
        <div className="text-sm leading-7 text-ink-soft">
          <p className="font-semibold text-ink">بعتنا كود 6 أرقام على بريدك</p>
          <p dir="ltr" className="text-left font-medium text-ink">{email}</p>
          <p>الحساب مش هيفتح غير لما تدخل الكود.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="verify-code" className="label">
            كود التأكيد
          </label>
          <input
            id="verify-code"
            ref={inputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            className="input text-center text-2xl font-bold tracking-[0.6em]"
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            disabled={loading}
            required
          />
        </div>

        {/* الكود بيوصل من جيميل، وساعات جيميل بيحطه في السبام. بنقولها صريحة عشان محدش يقف. */}
        <p className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs leading-6 text-ink-soft">
          مالقيتش الرسالة؟ بص في مجلد الرسائل غير المرغوب فيها (Spam أو Junk).
        </p>

        {error ? (
          <p className="text-sm font-medium text-danger-600" role="alert">
            {error}
          </p>
        ) : null}
        {info ? (
          <p className="text-sm font-medium text-success-700" role="status">
            {info}
          </p>
        ) : null}

        <button type="submit" className={`${buttonClassName} w-full py-3`} disabled={loading}>
          {loading ? (
            <>
              <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              بنتأكد…
            </>
          ) : (
            "أكّد الحساب"
          )}
        </button>

        <button
          type="button"
          onClick={resend}
          className="link-quiet mx-auto block text-sm"
          disabled={resending || cooldown > 0}
        >
          {cooldown > 0 ? `ابعت كود جديد بعد ${cooldown} ثانية` : resending ? "بنبعت…" : "ابعت كود جديد"}
        </button>
      </form>
    </div>
  );
}
