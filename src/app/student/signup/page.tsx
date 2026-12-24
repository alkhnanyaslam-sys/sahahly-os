"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import RegistrationClosedBanner from "@/components/RegistrationClosedBanner";
import GoogleAuthButton from "@/components/student/GoogleAuthButton";
import { AuthSteps, ExplorerMark } from "@/components/ExplorerPath";

/**
 * إنشاء حساب الطالب أولًا وتأكيد البريد بالكود، وبعدها التأهيل
 * (عمر/صف ← نظام/شعبة/ترم ← «ابدأ التعلم») في `/student/onboarding`.
 * مفيش خطوة اختيار مواد هنا ولا في التأهيل: كل مواد الصف بتفتح
 * تلقائيًا. العمر ولغة الدراسة بيتاخدوا مع الحساب لأن ملف الطالب
 * بيحتاجهم من أول لحظة، وبيتعرضوا قابلين للمراجعة في التأهيل.
 */

const LANGUAGES = [
  { code: "ar", label: "العربية" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
] as const;

const COUNTRIES = [
  "مصر", "السعودية", "الإمارات", "الكويت", "قطر", "البحرين", "عُمان",
  "الأردن", "لبنان", "العراق", "سوريا", "فلسطين", "ليبيا", "تونس",
  "الجزائر", "المغرب", "السودان", "اليمن", "أخرى",
];

export default function StudentSignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [country, setCountry] = useState("مصر");
  const [age, setAge] = useState("");
  const [language, setLanguage] = useState("ar");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [registrationClosed, setRegistrationClosed] = useState(false);
  const [attribution, setAttribution] = useState<{
    ref?: string;
    source?: string;
    campaign?: string;
  }>({});

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setAttribution({
        ref: params.get("ref") ?? window.localStorage.getItem("nz_ref") ?? undefined,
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

    if (fullName.trim().length < 2) return setError("اكتب اسمك.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("الإيميل مش مظبوط.");
    if (password.length < 8) return setError("كلمة السر 8 حروف على الأقل.");
    if (whatsapp.replace(/[^\d]/g, "").length < 8)
      return setError("رقم الواتساب مش مظبوط.");
    const ageNumber = Number(age);
    if (!Number.isInteger(ageNumber) || ageNumber < 5 || ageNumber > 80)
      return setError("اكتب عمرك بين 5 و80.");

    setSubmitting(true);
    try {
      const response = await fetch("/api/student/signup", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: ageNumber,
          study_language: language,
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          whatsapp: whatsapp.trim(),
          country,
          referral_code: attribution.ref || undefined,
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
    <main className="entry-hero"><div className="shell-narrow flex min-h-[calc(100vh-10rem)] flex-col justify-center py-10">
      <Link href="/" className="mb-6 flex min-h-11 items-center justify-center gap-2.5">
        <span className="brand-chip">
          <BrandMark className="h-[20px] w-[20px]" />
        </span>
        <BrandLockup />
      </Link>

      <div className="card p-5 sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <ExplorerMark className="anim-float h-16 w-16 shrink-0" />
          <AuthSteps steps={["الحساب", "تأكيد البريد", "صفك وشعبتك"]} current={verifyToken ? 1 : 0} className="min-w-0 flex-1" />
        </div>
        {verifyToken ? (
          <VerifyEmailStep
            email={email.trim().toLowerCase()}
            token={verifyToken}
            password={password}
            next="/student/onboarding"
            buttonClassName="btn-primary"
          />
        ) : (
          <>
            <h1 className="text-2xl font-bold text-ink">اعمل حسابك في نظملي</h1>
            <p className="mt-1 text-sm leading-7 text-ink-muted">
              هنبعت كود تأكيد على بريدك الأول، وبعدها تختار صفك وشعبتك وكل موادك
              هتفتح تلقائيًا.
            </p>

            <div className="mt-5">
              <GoogleAuthButton label="إنشاء حساب بـGoogle" />
            </div>
            <div className="my-5 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-line" />
              <span className="text-caption font-bold text-ink-muted">أو بالبريد</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <RegistrationClosedBanner
                closed={registrationClosed}
                onClosedChange={setRegistrationClosed}
              />
              <div>
                <label htmlFor="full-name" className="label">الاسم</label>
                <input
                  id="full-name"
                  className="input"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div>
                <label htmlFor="student-email" className="label">الإيميل</label>
                <input
                  id="student-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  className="input text-left"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                />
                <p className="mt-1 text-xs text-ink-muted">
                  كود التأكيد هيوصلك على البريد ده، وهو بريد دخولك بعد كده.
                </p>
              </div>
              <div>
                <label htmlFor="student-password" className="label">كلمة السر</label>
                <input
                  id="student-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  className="input text-left"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                />
                <p className="mt-1 text-xs text-ink-muted">8 حروف على الأقل.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-whatsapp" className="label">رقم الواتساب</label>
                  <input
                    id="student-whatsapp"
                    type="tel"
                    dir="ltr"
                    autoComplete="tel"
                    className="input text-left"
                    placeholder="01012345678"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label htmlFor="student-country" className="label">الدولة</label>
                  <select
                    id="student-country"
                    className="input"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    disabled={submitting}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-age" className="label">عمرك</label>
                  <input
                    id="student-age"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={80}
                    dir="ltr"
                    className="input text-center font-bold"
                    placeholder="16"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label htmlFor="student-language" className="label">لغة الدراسة</label>
                  <select
                    id="student-language"
                    className="input"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={submitting}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>{l.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {error ? (
                <p role="alert" className="alert-error">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              ) : null}

              <button
                type="submit"
                className="btn-primary min-h-12 w-full text-base"
                disabled={submitting || registrationClosed}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيعمل الحساب وبيبعت الكود…
                  </>
                ) : (
                  "إنشاء الحساب وإرسال كود التأكيد"
                )}
              </button>
              <p className="text-center text-caption leading-5 text-ink-muted">
                جلستك هتفضل محفوظة على جهازك، مش هتعيد إدخال بياناتك كل مرة.
              </p>
            </form>
          </>
        )}
      </div>

      {!verifyToken ? (
        <p className="mt-5 text-center text-sm text-ink-muted">
          لديك حساب؟{" "}
          <Link href="/student/login" className="link-quiet tap">
            تسجيل الدخول
          </Link>
          {" · "}
          <Link href="/?explore=1" className="link-quiet tap">
            تعرّف على المنصة
          </Link>
          {" · "}
          <Link href="/terms" className="link-quiet tap">
            الشروط
          </Link>
          {" · "}
          <Link href="/privacy" className="link-quiet tap">
            الخصوصية
          </Link>
        </p>
      ) : null}
      </div>
    </main>
  );
}
