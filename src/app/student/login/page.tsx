"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell from "@/components/AuthShell";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import GoogleAuthButton from "@/components/student/GoogleAuthButton";

function StudentLoginForm() {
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
  // لما الحساب يطلع غير مؤكد، بنبعتله كود جديد وبنعرضله شاشة الكود هنا نفسها
  // بدل ما نرميه على رسالة مسدودة.
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (!/^\S+@\S+\.\S+$/.test(email.trim()) || password.length < 6) {
      setError("الإيميل أو كلمة السر مش صح.");
      return;
    }

    setLoading(true);
    // الإيميل بيتخزن بحروف صغيرة: Ahmed@… وahmed@… نفس الحساب.
    const normalizedEmail = email.trim().toLowerCase();
    const nextParam = searchParams.get("next");
    const safeNext =
      nextParam && nextParam.startsWith("/student") && !nextParam.startsWith("//")
        ? nextParam
        : "/student";
    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (signInError || !data.user) {
        // حساب قديم بريده مش متأكد: كلمة السر الصح بتأكّده وبتدخّله،
        // بدل ما يتقفل بره حسابه ومفيش كود بيوصله أصلاً.
        if (signInError?.message.toLowerCase().includes("not confirmed")) {
          // مسار الحسابات القديمة: شغال بس لما التحقق بالبريد مقفول.
          // لما يكون شغال، الراوت ده بيرفض (403) وبنكمّل على الكود.
          const confirmed = await fetch("/api/student/confirm-email", {
            method: "POST",
        signal: AbortSignal.timeout(20_000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: normalizedEmail, password }),
          }).catch(() => null);

          if (confirmed?.ok) {
            const retry = await supabase.auth.signInWithPassword({
              email: normalizedEmail,
              password,
            });
            if (!retry.error && retry.data.user) {
              router.replace(safeNext);
              router.refresh();
              return;
            }
          }

          // كلمة السر صح والبريد هو اللي ناقص: نبعت كود جديد ونعرض الشاشة.
          const resent = await fetch("/api/student/resend-verify", {
            method: "POST",
        signal: AbortSignal.timeout(20_000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: normalizedEmail, password }),
          }).catch(() => null);
          const resentBody = (await resent?.json().catch(() => ({}))) as {
            verify_token?: string;
            error?: string;
          };

          if (resent?.ok && resentBody.verify_token) {
            setVerifyToken(resentBody.verify_token);
            setLoading(false);
            return;
          }

          setVerifyError(resentBody.error ?? null);
          setError(
            `بريدك لسه مش متأكد (${normalizedEmail}). اطلب كود جديد واكتبه، وبعد كده ادخل من هنا.`
          );
          setLoading(false);
          return;
        }
        setError(
          signInError && /timeout|abort|fetch/i.test(signInError.message)
            ? "الاتصال بطيء دلوقتي. جرّب تاني بعد ثواني."
            : "الإيميل أو كلمة السر مش صح."
        );
        setLoading(false);
        return;
      }

      if (!data.user.email_confirmed_at) {
        await supabase.auth.signOut({ scope: "local" });
        setError("بريدك لسه مش متأكد. افتح الكود اللي بعتناه على بريدك وادخله، وبعد كده ادخل من هنا.");
        setLoading(false);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("student_profiles")
        .select("user_id")
        .eq("user_id", data.user.id)
        .maybeSingle();

      if (profileError) {
        // فشل قراءة الملف (تشبع/مهلة) مش معناه إن الملف مش موجود:
        // قبل كده كنا بنخرّجه ونقوله «حسابك ناقص» وهو حسابه سليم.
        // الجلسة بتفضل قائمة والمحاولة التانية بتكمّل من نفس المكان.
        setError("دخلت، بس مقدرناش نقرا ملفك دلوقتي عشان الخادم مشغول. اضغط تسجيل الدخول تاني بعد ثواني.");
        setLoading(false);
        return;
      }

      if (!profile) {
        // ممكن يكون حساب مدرس دخل من بوابة الطالب بالغلط: نقوله صريحة
        // بدل «حسابك ناقص» اللي بتخليه يفتكر إن بياناته ضاعت.
        const { data: teacherRow } = await supabase
          .from("teachers")
          .select("id")
          .eq("id", data.user.id)
          .maybeSingle();
        await supabase.auth.signOut({ scope: "local" });
        setError(
          teacherRow
            ? "ده حساب مدرس، مش طالب. ادخل من بوابة المدرسين تحت."
            : "حسابك ناقص — مفيش ملف طالب مربوط بالإيميل ده. كمّل التسجيل من صفحة حساب جديد، أو كلّم مدرسك يبعتلك دعوة."
        );
        setLoading(false);
        return;
      }

      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setLoading(false);
    }
  }

  if (verifyToken) {
    return (
      <div className="mt-7">
        <VerifyEmailStep
          email={email.trim().toLowerCase()}
          token={verifyToken}
          password={password}
          next={
            searchParams.get("next")?.startsWith("/student")
              ? (searchParams.get("next") as string)
              : "/student"
          }
          buttonClassName="btn-primary"
        />
        {verifyError ? (
          <p role="alert" className="alert-error mt-3">{verifyError}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-7">
      <GoogleAuthButton />
      <div className="my-5 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className="text-caption font-bold text-ink-muted">أو بالبريد</span>
        <span className="h-px flex-1 bg-line" />
      </div>
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="student-email" className="label">
          الإيميل
        </label>
        <input
          id="student-email"
          type="email"
          dir="ltr"
          autoComplete="email"
          className="input text-left"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
        />
      </div>

      <div>
        <label htmlFor="student-password" className="label">
          كلمة السر
        </label>
        <input
          id="student-password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          className="input text-left"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
        />
      </div>

      {searchParams.get("reset") === "1" ? (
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
          className="alert-error"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      <button type="submit" className="btn-primary w-full text-base" disabled={loading}>
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            بيدخل...
          </>
        ) : (
          "تسجيل الدخول"
        )}
      </button>

      <div className="flex items-center justify-between gap-3 pt-1">
        <Link href="/forgot-password?audience=student" className="link-quiet tap">
          نسيت كلمة السر؟
        </Link>
        <Link href="/student/signup" className="link-quiet tap">
          اعمل حساب طالب
        </Link>
      </div>
      <p className="text-center text-caption leading-5 text-ink-muted">
        جلستك محفوظة على جهازك بأمان، فمش هتعيد إدخال بياناتك كل مرة إلا لو سجّلت خروج.
      </p>
    </form>
    </div>
  );
}

export default function StudentLoginPage() {
  return (
    <AuthShell
      audience="student"
      switchMode="login"
      showSteps={false}
      title="دخول الطالب"
      subtitle="ادخل تكمّل مذاكرتك وتبدأ كويز جديد."
      footer={
        <>
          مدرس أو سنتر؟{" "}
          <Link href="/login" className="link-quiet tap">
            بوابة المدرسين
          </Link>
        </>
      }
    >
      {/* هيكل بسيط بدل فراغ كامل أثناء تحميل نموذج الدخول (تدقيق 22 ديسمبر). */}
      <Suspense
        fallback={
          <div className="space-y-4" aria-busy="true" aria-live="polite">
            <div className="skeleton h-11 w-full" />
            <div className="skeleton h-11 w-full" />
            <div className="skeleton h-11 w-full" />
            <span className="sr-only">بيحمّل نموذج الدخول…</span>
          </div>
        }
      >
        <StudentLoginForm />
      </Suspense>
    </AuthShell>
  );
}
