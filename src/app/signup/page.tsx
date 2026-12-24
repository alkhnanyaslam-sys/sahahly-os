"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {Loader2} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, signupSchema } from "@/lib/validation";
import ThemeToggle from "@/components/ThemeToggle";
import AuthShell from "@/components/AuthShell";
import RegistrationClosedBanner from "@/components/RegistrationClosedBanner";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import GoogleAuthButton from "@/components/GoogleAuthButton";
import { subjectLabel } from "@/lib/utils";

interface SignupFormState {
  name: string;
  subject: string;
  phone: string;
  email: string;
  password: string;
}

const INITIAL_STATE: SignupFormState = {
  name: "",
  subject: "",
  phone: "",
  email: "",
  password: "",
};

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState<SignupFormState>(INITIAL_STATE);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [registrationClosed, setRegistrationClosed] = useState(false);

  function update<K extends keyof SignupFormState>(key: K, value: SignupFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = signupSchema.safeParse(form);
    if (!parsed.success) {
      setError(firstZodError(parsed.error));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const result: { error?: string; needs_verification?: boolean; verify_token?: string } =
        await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(result.error ?? "مقدرناش نعمل الحساب. جرّب تاني.");
        setLoading(false);
        return;
      }

      // الحساب اتعمل بس لسه محتاج كود التأكيد على البريد.
      if (result.needs_verification && result.verify_token) {
        setVerifyToken(result.verify_token);
        setLoading(false);
        return;
      }

      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        router.replace("/login");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  return (
    <AuthShell
      audience="teacher"
      switchMode="signup"
      title="اعمل حساب مدرس"
      subtitle="ابدأ تجربتك المجانية وأضف مجموعتك الأولى خلال دقائق."
      step={verifyToken ? 1 : 0}
      headerSlot={<ThemeToggle className="w-11 justify-center px-0" hideLabel />}
      footer={
        <>
          لديك حساب بالفعل؟{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
            تسجيل الدخول
          </Link>
        </>
      }
    >
        {verifyToken ? (
          <VerifyEmailStep
            email={form.email.trim().toLowerCase()}
            token={verifyToken}
            password={form.password}
            next="/dashboard"
          />
        ) : (
        <>
        <div className="mt-6">
          <GoogleAuthButton audience="teacher" label="إنشاء حساب بـGoogle" />
          <div className="divider-or" aria-hidden="true">أو بالبريد</div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <RegistrationClosedBanner closed={registrationClosed} onClosedChange={setRegistrationClosed} />
          <div>
            <label htmlFor="name" className="label">
              الاسم
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              className="input"
              placeholder="مثال: أ/ أحمد محمود"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div>
            <label htmlFor="subject" className="label">
              المادة
            </label>
            <input
              id="subject"
              type="text"
              className="input"
              placeholder="مثال: الرياضيات"
              value={subjectLabel(form.subject)}
              onChange={(e) => update("subject", e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div>
            <label htmlFor="phone" className="label">
              رقم الهاتف
            </label>
            <input
              id="phone"
              type="tel"
              dir="ltr"
              autoComplete="tel"
              className="input text-left"
              placeholder="01012345678"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              disabled={loading}
              required
            />
          </div>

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
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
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
              autoComplete="new-password"
              className="input text-left"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              disabled={loading}
              required
            />
            <p className="field-hint">8 حروف على الأقل.</p>
          </div>

          {error ? (
            <p
              role="alert"
              className="alert-error"
            >
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn-primary w-full py-3 text-base" disabled={loading || registrationClosed}>
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                بيعمل الحساب...
              </>
            ) : (
              "اعمل الحساب"
            )}
          </button>
        </form>
        </>
        )}
    </AuthShell>
  );
              }
