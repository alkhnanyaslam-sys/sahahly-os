"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {Loader2} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, loginSchema } from "@/lib/validation";
import { siteConfig } from "@/config/site";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    searchParams.get("unconfirmed") === "1"
      ? "بريدك لسه مش متأكد. افتح الكود اللي بعتناه على بريدك وادخله، وبعد كده ادخل من هنا."
      : null
  );
  const [loading, setLoading] = useState(false);
  const passwordWasReset = searchParams.get("reset") === "1";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(firstZodError(parsed.error));
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        setError(
          /timeout|abort|fetch/i.test(signInError.message)
            ? "الاتصال بطيء دلوقتي. جرّب تاني بعد ثواني."
            : signInError.message.toLowerCase().includes("not confirmed")
            ? "بريدك لسه مش متأكد. افتح الكود اللي بعتناه وادخله، أو اعمل حساب جديد بنفس البريد تاني عشان نبعت كود جديد."
            : "الإيميل أو كلمة السر مش صح."
        );
        setLoading(false);
        return;
      }

      // بوابة إضافية على العميل: الحساب غير المؤكد مايفضلش داخل بجلسة.
      if (signInData?.user && !signInData.user.email_confirmed_at) {
        await supabase.auth.signOut();
        setError("بريدك لسه مش متأكد. افتح الكود اللي بعتناه على بريدك وادخله، وبعد كده ادخل من هنا.");
        setLoading(false);
        return;
      }

      const next = searchParams.get("next");
      const target = next && next.startsWith("/dashboard") ? next : "/dashboard";
      router.replace(target);
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
      <div>
        <label htmlFor="email" className="label">
          الإيميل
        </label>
        <input
          id="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          className="input text-left"
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      <div>
        <label htmlFor="password" className="label">
          كلمة السر
        </label>
        <input
          id="password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          className="input text-left"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      {passwordWasReset ? (
        <p
          role="status"
          className="rounded-control border border-success-100 bg-success-50 px-3.5 py-2.5 text-sm text-success-700"
        >
          كلمة السر اتغيرت. سجّل دخول بكلمة السر الجديدة.
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-control border border-danger-100 bg-danger-50 px-3.5 py-2.5 text-sm text-danger-700"
        >
          {error}
        </p>
      ) : null}

      <div className="flex justify-start">
        <Link
          href="/forgot-password"
          className="text-sm font-semibold text-sky-700 underline-offset-4 hover:underline"
        >
          نسيت كلمة السر؟
        </Link>
      </div>

      <button type="submit" className="btn-primary w-full py-3 text-base" disabled={loading}>
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            بيسجّل الدخول...
          </>
        ) : (
          "تسجيل الدخول"
        )}
      </button>
    </form>
  );
}

export default LoginForm;
