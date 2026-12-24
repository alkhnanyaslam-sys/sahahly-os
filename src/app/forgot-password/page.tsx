"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import {Loader2, MailCheck} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { emailOnlySchema, firstZodError } from "@/lib/validation";
import { siteConfig } from "@/config/site";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";

const LINK_ERRORS: Record<string, string> = {
  expired: "الرابط ده انتهت صلاحيته أو اتستخدم قبل كده. اطلب رابط جديد.",
  invalid: "الرابط مش شغال. اطلب رابط جديد من هنا.",
};

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const linkError = LINK_ERRORS[searchParams.get("error") ?? ""] ?? null;

  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = emailOnlySchema.safeParse({ email });
    if (!parsed.success) {
      setError(firstZodError(parsed.error));
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        // القالب الافتراضي (خطة مجانية) بيرجّع التوكن في الهاش، والهاش مبيوصلش للسيرفر،
        // فبنودّي الرابط على صفحة كلمة السر الجديدة اللي بتقرا الهاش بنفسها.
        redirectTo: `${window.location.origin}/reset-password`,
      });
      // فشل حقيقي (حد إرسال/شبكة/مهلة) يتعرض كخطأ إعادة محاولة؛ النجاح
      // بيضل بصيغة «إذا كان مسجلًا» فمفيش كشف لوجود الحساب من عدمه.
      if (resetError) {
        setError("مقدرناش نبعت الرابط دلوقتي. استنى دقيقة وجرّب تاني.");
        return;
      }
      setSent(true);
    } catch {
      setError("مقدرناش نبعت الرابط دلوقتي. جرّب تاني بعد شوية.");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="mt-6 space-y-4" role="status">
        <div className="alert-success">
          <MailCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-success-700" />
          <p>
            إذا كان هذا البريد مسجلًا لدينا فسيصلك رابط إعادة التعيين خلال دقائق. راجع صندوق
            الوارد والبريد غير المرغوب فيه.
          </p>
        </div>
        <p className="text-center text-sm text-ink-muted">
          لم يصلك شيء؟{" "}
          <button
            type="button"
            onClick={() => setSent(false)}
            className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline"
          >
            جرّب بريدًا آخر
          </button>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
      {linkError ? (
        <p
          role="alert"
          className="alert-error"
        >
          {linkError}
        </p>
      ) : null}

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
          onChange={(event) => setEmail(event.target.value)}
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
            بيبعت الرابط...
          </>
        ) : (
          "ابعت رابط إعادة التعيين"
        )}
      </button>
    </form>
  );
}

function BackToLogin() {
  const searchParams = useSearchParams();
  // رابط الرجوع بس بيحترم البوابة اللي جه منها؛ رابط الإيميل نفسه
  // ثابت عشان قائمة السماح في Supabase ما تتكسرش.
  const href =
    searchParams.get("audience") === "student" ? "/student/login" : "/login";
  return (
    <p className="mt-6 text-center text-sm text-ink-muted">
      افتكرت كلمة السر؟{" "}
      <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-primary-deep underline-offset-4 hover:underline">
        رجوع لتسجيل الدخول
      </Link>
    </p>
  );
}

export default function ForgotPasswordPage() {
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

        <h1 className="mt-6 text-center text-2xl font-bold text-ink">نسيت كلمة السر؟</h1>
        <p className="mt-1 text-center text-sm text-ink-muted">
          أدخل بريدك الإلكتروني وسنرسل لك رابطًا لتعيين كلمة سر جديدة.
        </p>

        <Suspense fallback={null}>
          <ForgotPasswordForm />
        </Suspense>

        <Suspense fallback={null}>
          <BackToLogin />
        </Suspense>
      </div>
    </main>
  );
}
