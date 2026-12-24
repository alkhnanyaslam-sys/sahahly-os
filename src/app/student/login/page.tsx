"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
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
        // ممكن يكون حساب مدرس دخل من بوابة الطالب بالغلط: نقوله صريحة.
        // وحساب الطالب الجديد اللي لسه ما كمّلش التأهيل (الملف بيتنشأ
        // هناك) بيروح يكمل من حيث وقف بدل ما يتقفل بره حسابه.
        const { data: teacherRow } = await supabase
          .from("teachers")
          .select("id")
          .eq("id", data.user.id)
          .maybeSingle();
        if (teacherRow) {
          await supabase.auth.signOut({ scope: "local" });
          setError("ده حساب مدرس، مش طالب. ادخل من بوابة المدرسين تحت.");
          setLoading(false);
          return;
        }
        router.replace("/student/onboarding");
        router.refresh();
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
      <div>
        <VerifyEmailStep
          email={email.trim().toLowerCase()}
          token={verifyToken}
          password={password}
          next={
            searchParams.get("next")?.startsWith("/student")
              ? (searchParams.get("next") as string)
              : "/student"
          }
        />
        {verifyError ? (
          <p role="alert" className="warn-strip">{verifyError}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <h1>تسجيل الدخول إلى نظملي</h1>
      <p className="sub">
        ادخل بجوجل أو بالبريد اللي سجلت بيه — وفي الحالتين هيوصلك كود تحقق.
      </p>
      <GoogleAuthButton label="الدخول بجوجل" note={false} />
      <div className="x-or">أو بالبريد وكلمة السر</div>
      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="student-email">البريد المسجل</label>
          <input
            id="student-email"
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
          <label htmlFor="student-password">كلمة السر</label>
          <input
            id="student-password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
        </div>

        {searchParams.get("reset") === "1" ? (
          <p
            role="status"
            className="warn-strip"
            style={{ background: "var(--teal-soft)", borderColor: "#8fd8c8", color: "var(--teal-d)" }}
          >
            كلمة السر اتغيرت. سجّل دخول بكلمة السر الجديدة.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="warn-strip">
            {error}
          </p>
        ) : null}

        <div className="ob-nav">
          <button type="submit" className="btn block" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                بيدخل...
              </>
            ) : (
              "تسجيل الدخول ←"
            )}
          </button>
        </div>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".9rem" }}>
          نسيت كلمة السر؟{" "}
          <Link href="/forgot-password?audience=student">ابعت كود تحقق للبريد</Link>
        </p>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
          معندكش حساب؟ <Link href="/student/signup">اعمل حساب طالب</Link>
        </p>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
          جلستك محفوظة على جهازك بأمان، فمش هتعيد إدخال بياناتك كل مرة إلا لو سجّلت
          خروج.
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
      heroTitle={
        <h1>
          أهلًا بعودتك، كمّل <span className="hl">رحلتك</span>
        </h1>
      }
      heroText="ادخل تكمّل مذاكرتك من حيث توقفت — جلستك محفوظة على جهازك."
      bubble="أهلًا بعودتك يا بطل! يلا نكمل من حيث وقفنا؟"
    >
      {/* هيكل بسيط بدل فراغ كامل أثناء تحميل نموذج الدخول (تدقيق 22 ديسمبر). */}
      <Suspense
        fallback={
          <div aria-busy="true" aria-live="polite" style={{ textAlign: "center", padding: "2rem 0" }}>
            <Loader2 size={28} className="animate-spin" aria-hidden="true" />
            <span className="sr-only">بيحمّل نموذج الدخول…</span>
          </div>
        }
      >
        <StudentLoginForm />
      </Suspense>
    </AuthShell>
  );
}
