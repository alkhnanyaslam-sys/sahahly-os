"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { DemoIcon } from "@/components/AuthShell";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import RegistrationClosedBanner from "@/components/RegistrationClosedBanner";
import GoogleAuthButton from "@/components/student/GoogleAuthButton";

/**
 * إنشاء حساب الطالب — شاشة الديمو حرفيًا (خطوة 1 من 5):
 * بطاقتا دور، الاسم، البريد وكلمة السر جنبًا لجنب، كود برومو
 * المدرس الاختياري (خصم 20٪، وبيتعبى من رابط الإحالة)، فاصل
 * «أو» و«المتابعة بجوجل»، ثم «إنشاء الحساب ←».
 * الحقول الحقيقية الزائدة (واتساب/دولة/عمر/لغة دراسة) مش هنا:
 * بتتاخد في خطوة التأهيل اللاحقة من غير فقدان وظيفة.
 * البرومو مربوط بمنطق الإحالة القائم (referral_code).
 */
export default function StudentSignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [promo, setPromo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [registrationClosed, setRegistrationClosed] = useState(false);
  const [attribution, setAttribution] = useState<{
    source?: string;
    campaign?: string;
  }>({});

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref") ?? window.localStorage.getItem("nz_ref");
      if (ref) setPromo(ref.toUpperCase());
      setAttribution({
        source:
          params.get("utm_source") ??
          window.localStorage.getItem("nz_source") ??
          undefined,
        campaign:
          params.get("utm_campaign") ??
          window.localStorage.getItem("nz_campaign") ??
          undefined,
      });
    } catch {
      // بلا إسناد — التسجيل بيكمل عادي.
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (fullName.trim().length < 2) return setError("اكتب اسمك الأول");
    if (!/^\S+@\S+\.\S+$/.test(email.trim()))
      return setError("اكتب بريد إلكتروني صحيح");
    if (password.length < 8) return setError("كلمة السر 8 حروف على الأقل.");

    setSubmitting(true);
    try {
      const response = await fetch("/api/student/signup", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          referral_code: promo.trim().toUpperCase() || undefined,
          acquisition_source: attribution.source || undefined,
          utm_campaign: attribution.campaign || undefined,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        needs_verification?: boolean;
        verify_token?: string;
      };
      if (!response.ok) {
        setError(result.error ?? "مقدرناش نعمل الحساب. جرّب تاني.");
        setSubmitting(false);
        return;
      }
      // الحساب اتعمل، وتأكيد البريد بالكود هو الخطوة الجاية قبل التأهيل.
      if (result.needs_verification && result.verify_token) {
        setVerifyToken(result.verify_token);
        setSubmitting(false);
        return;
      }
      try {
        const supabase = createClient();
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInError) throw signInError;
      } catch {
        setError("حسابك اتعمل، بس محتاج تدخل من صفحة الدخول مرة واحدة.");
        setSubmitting(false);
        return;
      }
      router.replace("/student/onboarding");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      audience="student"
      switchMode="signup"
      step={verifyToken ? 1 : 0}
      previewName={fullName}
      bubble={
        verifyToken ? (
          "خطوة صغيرة عشان نتأكد إن البريد بتاعك فعلًا."
        ) : (
          "أهلًا! أنا «نُظمي» صاحبك في رحلة المذاكرة. يلا نبدأ؟"
        )
      }
    >
      {verifyToken ? (
        <VerifyEmailStep
          email={email.trim().toLowerCase()}
          token={verifyToken}
          password={password}
          next="/student/onboarding"
        />
      ) : (
        <>
          <h1>أهلًا بيك في نظملي</h1>
          <p className="sub">اعمل حسابك في أقل من دقيقة.</p>
          <div className="role-grid">
            <button type="button" className="role-card on" aria-pressed="true">
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="grad" />
              </span>
              <b>أنا طالب</b>
              <span>مذاكرة، بنك أسئلة، وامتحانات</span>
            </button>
            <Link
              href="/signup"
              className="role-card t"
              style={{ textDecoration: "none", display: "block" }}
            >
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="users" />
              </span>
              <b>أنا مدرس</b>
              <span>مجموعات، حضور، وتصحيح ذكي</span>
            </Link>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <RegistrationClosedBanner
              closed={registrationClosed}
              onClosedChange={setRegistrationClosed}
            />
            <div className="field">
              <label htmlFor="f-name">الاسم بالكامل</label>
              <input
                id="f-name"
                autoComplete="name"
                placeholder="مثال: أحمد محمود سامي"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="frow">
              <div className="field">
                <label htmlFor="f-email">البريد الإلكتروني</label>
                <input
                  id="f-email"
                  type="email"
                  dir="ltr"
                  style={{ textAlign: "left" }}
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="field">
                <label htmlFor="f-pass">كلمة السر</label>
                <input
                  id="f-pass"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="f-promo">كود برومو المدرس (اختياري)</label>
              <input
                id="f-promo"
                dir="ltr"
                style={{ textAlign: "left" }}
                placeholder="NAZEMLY-2026"
                value={promo}
                onChange={(e) => setPromo(e.target.value.toUpperCase())}
                disabled={submitting}
              />
              <p className="small muted" style={{ marginTop: ".35rem" }}>
                لو مدرسك بعتلك كود أو دخلت من رابط الإحالة بتاعه، الكود هيتعبى هنا
                لوحده ويديك خصم 20٪ على اشتراكك. معندكش كود؟ سيبه فاضي وكمل عادي.
              </p>
            </div>

            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}

            <div className="x-or">أو</div>
            <GoogleAuthButton label="المتابعة بجوجل" />

            <div className="ob-nav">
              <button
                type="submit"
                className="btn block"
                disabled={submitting || registrationClosed}
              >
                {submitting ? (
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

          <p className="small muted" style={{ textAlign: "center", marginTop: "1rem" }}>
            عندك حساب بالفعل؟ <Link href="/student/login">سجّل دخولك</Link>
          </p>
          <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
            <Link href="/terms">الشروط</Link>
            {" · "}
            <Link href="/privacy">الخصوصية</Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
