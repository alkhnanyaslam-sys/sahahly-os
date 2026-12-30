"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { emailOnlySchema, firstZodError } from "@/lib/validation";
import AuthShell, { DemoIcon } from "@/components/AuthShell";
import { DemoSpinner } from "@/components/DemoIcon";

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
      <div role="status">
        <div className="mail-ic">
          <DemoIcon name="mail" />
        </div>
        <h1 style={{ textAlign: "center" }}>
          تأكيد البريد الإلكتروني <DemoIcon name="mail" />
        </h1>
        <p className="sub" style={{ textAlign: "center" }}>
          إذا كان هذا البريد مسجلًا لدينا فسيصلك رابط إعادة التعيين خلال دقائق. راجع
          صندوق الوارد والبريد غير المرغوب فيه.
        </p>
        <p className="small muted" style={{ textAlign: "center", marginTop: "1rem" }}>
          ما وصلكش شيء؟{" "}
          <button
            type="button"
            onClick={() => setSent(false)}
            style={{ color: "var(--blue)", fontWeight: 700, minHeight: 0 }}
          >
            جرّب بريدًا آخر
          </button>
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mail-ic">
        <DemoIcon name="mail" />
      </div>
      <h1 style={{ textAlign: "center" }}>نسيت كلمة السر؟</h1>
      <p className="sub" style={{ textAlign: "center" }}>
        اكتب بريدك المسجل وهنبعتلك رابط تعيين كلمة سر جديدة.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        {linkError ? (
          <p role="alert" className="warn-strip">
            {linkError}
          </p>
        ) : null}
        <div className="field">
          <label htmlFor="email">البريد المسجل</label>
          <input
            id="email"
            type="email"
            dir="ltr"
            style={{ textAlign: "left" }}
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={loading}
            required
          />
        </div>
        {error ? (
          <p role="alert" className="warn-strip">
            {error}
          </p>
        ) : null}
        <div className="ob-nav">
          <button type="submit" className="btn teal block" disabled={loading}>
            {loading ? (
              <>
                <DemoSpinner size={16} />
                بيبعت الرابط...
              </>
            ) : (
              "ابعت رابط إعادة التعيين ←"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

function BackToLogin() {
  const searchParams = useSearchParams();
  // رابط الرجوع بس بيحترم البوابة اللي جه منها؛ رابط الإيميل نفسه
  // ثابت عشان قائمة السماح في Supabase ما تتكسرش.
  const href =
    searchParams.get("audience") === "student" ? "/student/login" : "/login";
  return (
    <p className="small muted" style={{ textAlign: "center", marginTop: "1rem" }}>
      افتكرت كلمة السر؟ <Link href={href}>رجوع لتسجيل الدخول</Link>
    </p>
  );
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      audience="student"
      switchMode="login"
      showSteps={false}
      heroTitle={
        <h1>
          نسيت كلمة السر؟ <span className="hl">ولا يهمك</span>
        </h1>
      }
      heroText="هنبعتلك رابط على بريدك المسجل تعيّن منه كلمة سر جديدة وترجع تكمل رحلتك."
      bubble="خطوة صغيرة عشان نتأكد إن البريد بتاعك فعلًا."
    >
      <Suspense
        fallback={
          <div aria-busy="true" aria-live="polite" style={{ textAlign: "center", padding: "2rem 0" }}>
            <DemoSpinner size={28} />
            <span className="sr-only">بيحمّل نموذج إعادة تعيين كلمة السر…</span>
          </div>
        }
      >
        <ForgotPasswordForm />
      </Suspense>
      <Suspense fallback={null}>
        <BackToLogin />
      </Suspense>
    </AuthShell>
  );
}
