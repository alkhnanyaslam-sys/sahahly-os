"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import DemoIcon from "@/components/owner/DemoIcon";

export function OwnerLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [totpCode, setTotpCode] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (mfaRequired && !/^\d{6}$/.test(totpCode.trim())) {
      setError("اكتب كود التحقق المكوّن من 6 أرقام.");
      return;
    }
    if (!mfaRequired && (!email.trim() || !password)) {
      setError("بيانات الدخول غير صحيحة.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/owner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mfaRequired
            ? { totp_code: totpCode.trim() }
            : { email: email.trim(), password }
        ),
      });

      const okBody = response.ok
        ? ((await response.clone().json().catch(() => ({}))) as {
            mfa_required?: boolean;
          })
        : null;
      if (okBody?.mfa_required) {
        setMfaRequired(true);
        setPassword("");
        setLoading(false);
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(
          response.status === 429
            ? "محاولات كتير. جرّب تاني بعد شوية."
            : body.error ?? "بيانات الدخول غير صحيحة."
        );
        setLoading(false);
        return;
      }

      router.replace("/owner");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label
          htmlFor="owner-email"
          className="nz-x-label"
        >
          البريد الإلكتروني
        </label>
        <div className="relative">
          <input
            id="owner-email"
            required
            type="email"
            dir="ltr"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            placeholder="name@example.com"
            className="nz-x-input ps-11 text-left"
          />
          <DemoIcon
            name="mail"
            size={18}
            className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 nz-x-muted"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="owner-password"
          className="nz-x-label"
        >
          كلمة السر
        </label>
        <div className="relative">
          <input
            id="owner-password"
            required
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            placeholder="••••••••"
            className="nz-x-input ps-11 text-left"
          />
          <DemoIcon
            name="lock"
            size={18}
            className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 nz-x-muted"
          />
        </div>
      </div>

      {mfaRequired ? (
        <div>
          <label htmlFor="owner-totp" className="nz-x-label">
            كود التحقق من تطبيق المصادقة
          </label>
          <input
            id="owner-totp"
            required
            type="text"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            maxLength={6}
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
            disabled={loading}
            className="nz-x-input ps-11 text-left"
          />
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="nz-x-alert error"
        >
          <DemoIcon name="help" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="nz-x-btn w-full"
      >
        {loading ? (
          <>
            <DemoIcon name="refresh" size={16} className="animate-spin" />
            بيتأكد...
          </>
        ) : (
          <>
            <DemoIcon name="lock" size={17} />
            {mfaRequired ? "تأكيد الكود والدخول" : "دخول لوحة التحكم"}
          </>
        )}
      </button>
      {!mfaRequired ? (
        <p className="text-center text-sm">
          <a href="/forgot-password" className="font-semibold underline-offset-4 hover:underline">
            نسيت كلمة السر؟
          </a>
        </p>
      ) : null}
    </form>
  );
      }
