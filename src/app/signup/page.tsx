"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, signupSchema } from "@/lib/validation";
import AuthShell, { DemoIcon } from "@/components/AuthShell";
import RegistrationClosedBanner from "@/components/RegistrationClosedBanner";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import GoogleAuthButton from "@/components/GoogleAuthButton";
import { subjectLabel } from "@/lib/utils";

/**
 * إنشاء حساب المدرس — شاشة الديمو حرفيًا (خطوة 1 من 5):
 * بطاقتا دور، الاسم، البريد وكلمة السر جنبًا لجنب، فاصل
 * «أو» و«المتابعة بجوجل»، ثم «إنشاء الحساب ←».
 * المدرس ما بيشوفش أي برومو كود وهو بيسجل؛ كوده الخاص بيظهر
 * داخل المنصة في إعداداته الشخصية بس.
 * بالبنفسجي. المادة والهاتف الحقيقيان بيتاخدوا في خطوة الجاهزية
 * (شاشة تأكيد الديمو) من غير تشويه شاشة إنشاء الحساب.
 */
function TeacherSignupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [phase, setPhase] = useState<"signup" | "verify" | "complete">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [subject, setSubject] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [registrationClosed, setRegistrationClosed] = useState(false);

  // رجوع مدرس حسابه اتعمل ولسه ما كمّلش المادة والهاتف.
  useEffect(() => {
    if (searchParams.get("complete") !== "1") return;
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      if (typeof user.user_metadata?.name === "string") {
        setName(user.user_metadata.name);
      }
      if (user.email) setEmail(user.email);
      setPhase("complete");
    })();
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = signupSchema.safeParse({ name, email, password });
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

      const result: {
        error?: string;
        needs_verification?: boolean;
        needs_profile?: boolean;
        verify_token?: string;
      } = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(result.error ?? "مقدرناش نعمل الحساب. جرّب تاني.");
        setLoading(false);
        return;
      }

      if (result.needs_verification && result.verify_token) {
        setVerifyToken(result.verify_token);
        setPhase("verify");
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

      if (result.needs_profile) {
        setPhase("complete");
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  async function handleComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    if (subject.trim().length < 2) return setError("اكتب المادة.");
    if (phone.replace(/[^\d]/g, "").length < 8)
      return setError("رقم الهاتف مش صح. اكتبه بالأرقام زي 01012345678.");

    setLoading(true);
    try {
      const response = await fetch("/api/auth/complete-teacher", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          subject: subject.trim(),
          phone: phone.trim(),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(result.error ?? "مقدرناش نكمل سجل المدرس. جرّب تاني.");
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setLoading(false);
    }
  }

  const firstName = name.trim().split(/\s+/)[0] || "أستاذنا";

  return (
    <AuthShell
      audience="teacher"
      switchMode="signup"
      step={phase === "verify" ? 1 : phase === "complete" ? 4 : 0}
      previewName={name}
      bubble={
        phase === "verify"
          ? "خطوة صغيرة عشان نتأكد إن البريد بتاعك فعلًا."
          : phase === "complete"
            ? "لوحتك جاهزة يا أستاذنا. اضغط وابدأ!"
            : "أهلًا يا أستاذنا! أنا «نُظمي»… هوريك إزاي المنصة هتنظم شغلك كله."
      }
    >
      {phase === "verify" && verifyToken ? (
        <VerifyEmailStep
          email={email.trim().toLowerCase()}
          token={verifyToken}
          password={password}
          next="/dashboard"
          onVerified={() => setPhase("complete")}
        />
      ) : phase === "complete" ? (
        <>
          <div className="success-ic">
            <DemoIcon name="check" />
          </div>
          <h1 style={{ textAlign: "center" }}>كل شيء جاهز يا {firstName}</h1>
          <p className="sub">
            راجع بياناتك، واضغط ابدأ — المنصة هتفتح على طول.
          </p>
          <div className="summary">
            <div className="row">
              <span className="muted">الاسم</span>
              <b>{name.trim() || "—"}</b>
            </div>
            <div className="row">
              <span className="muted">نوع الحساب</span>
              <b>مدرس</b>
            </div>
            <div className="row">
              <span className="muted">البريد المسجل</span>
              <b dir="ltr">{email.trim().toLowerCase() || "—"}</b>
            </div>
            <div className="row">
              <span className="muted">التحقق وكلمة السر</span>
              <b>بريد موثق ✓ • كلمة سر معيّنة ✓</b>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: "1rem" }}>
            هتلاقي مجموعاتك وطلابك وحضور اليوم وتصحيح كتابة اليد مستنيينك في لوحة
            المدرس.
          </p>
          <form onSubmit={handleComplete} noValidate>
            <div className="frow" style={{ marginTop: "1rem" }}>
              <div className="field">
                <label htmlFor="t-subject">المادة</label>
                <input
                  id="t-subject"
                  placeholder="مثال: الرياضيات"
                  value={subjectLabel(subject)}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={loading}
                />
              </div>
              <div className="field">
                <label htmlFor="t-phone">رقم الهاتف</label>
                <input
                  id="t-phone"
                  type="tel"
                  dir="ltr"
                  style={{ textAlign: "left" }}
                  autoComplete="tel"
                  placeholder="01012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={loading}
                />
              </div>
            </div>
            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}
            <div className="ob-nav">
              <button
                type="submit"
                className="btn violet"
                style={{ fontSize: "1.12rem" }}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيجهّز لوحتك…
                  </>
                ) : (
                  "ابدأ التدريس"
                )}
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          <h1>أهلًا بيك في نظملي</h1>
          <p className="sub">اعمل حسابك في أقل من دقيقة.</p>
          <div className="role-grid">
            <Link
              href="/student/signup"
              className="role-card"
              style={{ textDecoration: "none", display: "block" }}
            >
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="grad" />
              </span>
              <b>أنا طالب</b>
              <span>مذاكرة، بنك أسئلة، وامتحانات</span>
            </Link>
            <button type="button" className="role-card t on" aria-pressed="true">
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="users" />
              </span>
              <b>أنا مدرس</b>
              <span>مجموعات، حضور، وتصحيح ذكي</span>
            </button>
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
                placeholder="مثال: أستاذ محمد الشاذلي"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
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
                  disabled={loading}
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
                  disabled={loading}
                />
              </div>
            </div>
            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}
            <div className="ob-nav">
              <button
                type="submit"
                className="btn violet"
                style={{ fontSize: "1.12rem" }}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    بيجهّز لوحتك…
                  </>
                ) : (
                  "ابدأ التدريس"
                )}
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          <h1>أهلًا بيك في نظملي</h1>
          <p className="sub">اعمل حسابك في أقل من دقيقة.</p>
          <div className="role-grid">
            <Link
              href="/student/signup"
              className="role-card"
              style={{ textDecoration: "none", display: "block" }}
            >
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="grad" />
              </span>
              <b>أنا طالب</b>
              <span>مذاكرة، بنك أسئلة، وامتحانات</span>
            </Link>
            <button type="button" className="role-card t on" aria-pressed="true">
              <span className="tick">✓</span>
              <span className="ic">
                <DemoIcon name="users" />
              </span>
              <b>أنا مدرس</b>
              <span>مجموعات، حضور، وتصحيح ذكي</span>
            </button>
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
                placeholder="مثال: أستاذ محمد الشاذلي"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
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
                  disabled={loading}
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
                  disabled={loading}
                />
              </div>
            </div>
            {error ? (
              <p role="alert" className="warn-strip">
                {error}
              </p>
            ) : null}

            <div className="x-or">أو</div>
            <GoogleAuthButton audience="teacher" label="المتابعة بجوجل" />

            <div className="ob-nav">
              <button
                type="submit"
                className="btn block violet"
                disabled={loading || registrationClosed}
              >
                {loading ? (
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
            عندك حساب بالفعل؟ <Link href="/login">سجّل دخولك</Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <TeacherSignupInner />
    </Suspense>
  );
}
