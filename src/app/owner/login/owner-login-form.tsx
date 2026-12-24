"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Lock, Mail } from "lucide-react";

export function OwnerLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (!email.trim() || !password) {
      setError("بيانات الدخول غير صحيحة.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/owner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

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
          className="label"
        >
          البريد الإلكتروني
        </label>
        <div className="relative">
          <input
            id="owner-email"
            type="email"
            dir="ltr"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            placeholder="name@example.com"
            className="input pe-11 text-left"
          />
          <Mail
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="owner-password"
          className="label"
        >
          كلمة السر
        </label>
        <div className="relative">
          <input
            id="owner-password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            placeholder="••••••••"
            className="input pe-11 text-left"
          />
          <Lock
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="alert-error"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="btn-primary w-full"
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            بيتأكد...
          </>
        ) : (
          <>
            <Lock size={17} aria-hidden="true" />
            دخول لوحة التحكم
          </>
        )}
      </button>
    </form>
  );
      }
