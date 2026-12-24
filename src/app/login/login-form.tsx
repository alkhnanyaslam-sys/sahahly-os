"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {Loader2} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { firstZodError, loginSchema } from "@/lib/validation";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import GoogleAuthButton from "@/components/GoogleAuthButton";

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
  // حساب مدرس بريده مش متأكد وقفل صفحة الكود: بنبعتله كود جديد وبنعرض
  // شاشة الكود هنا، بدل «اعمل حساب جديد» اللي التسجيل بيرفضه أصلًا.
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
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

      const next = searchParams.get("next");
      const target =
        next && next.startsWith("/dashboard") && !next.startsWith("//")
          ? next
          : "/dashboard";

      if (signInError || !signInData?.user) {
        if (signInError?.message.toLowerCase().includes("not confirmed")) {
          // تحقق مقفول وحساب قديم: كلمة السر الصح بتأكّد وبتدخّل.
          const confirmed = await fetch("/api/auth/confirm-email-login", {
            method: "POST",
            signal: AbortSignal.timeout(20_000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: parsed.data.email, password: parsed.data.password }),
          }).catch(() => null);
          if (confirmed?.ok) {
            const retry = await supabase.auth.signInWithPassword({
              email: parsed.data.email,
              password: parsed.data.password,
            });
            if (!retry.error && retry.data.user) {
              router.replace(target);
              router.refresh();
              return;
            }
          }
          // تحقق شغال: كود جديد وشاشة الكود هنا نفسها.
          const resent = await fetch("/api/auth/resend-verify-login", {
            method: "POST",
            signal: AbortSignal.timeout(20_000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: parsed.data.email, password: parsed.data.password }),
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
          setError(
            resentBody.error ??
              "بريدك لسه مش متأكد. اطلب كود جديد واكتبه، وبعد كده ادخل من هنا."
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

      // بوابة إضافية على العميل: الحساب غير المؤكد مايفضلش داخل بجلسة.
      if (!signInData.user.email_confirmed_at) {
        await supabase.auth.signOut({ scope: "local" });
        setError("بريدك لسه مش متأكد. افتح الكود اللي بعتناه على بريدك وادخله، وبعد كده ادخل من هنا.");
        setLoading(false);
        return;
      }

      // طالب دخل من بوابة المدرس بالغلط: قبل كده كان بيتلف بين /login
      // و/dashboard ويفتكر إن كلمة سره مرفوضة. بنقوله صريحة ونخرّجه
      // من الجهاز ده بس. فشل القراءة ما بيمنعش الدخول: حارس اللوحة
      // على السيرفر هو اللي بيقرر.
      const [{ data: studentProfile }, { data: teacherRow }] = await Promise.all([
        supabase
          .from("student_profiles")
          .select("user_id")
          .eq("user_id", signInData.user.id)
          .maybeSingle(),
        supabase
          .from("teachers")
          .select("id")
          .eq("id", signInData.user.id)
          .maybeSingle(),
      ]);
      if (studentProfile && !teacherRow) {
        await supabase.auth.signOut({ scope: "local" });
        setError("ده حساب طالب، مش مدرس. ادخل من بوابة الطالب: /student/login");
        setLoading(false);
        return;
      }
      if (!teacherRow && signInData.user.user_metadata?.role === "teacher") {
        // حساب مدرس اتعمل ولسه ما كمّلش المادة والهاتف في خطوة الجاهزية.
        router.replace("/signup?complete=1");
        router.refresh();
        return;
      }

      router.replace(target);
      router.refresh();
    } catch {
      setError("حصل خطأ مش متوقع. جرّب تاني.");
      setLoading(false);
    }
  }

  if (verifyToken) {
    const next = searchParams.get("next");
    return (
      <VerifyEmailStep
        email={email.trim().toLowerCase()}
        token={verifyToken}
        password={password}
        next={next && next.startsWith("/dashboard") ? next : "/dashboard"}
      />
    );
  }

  return (
    <div>
      <h1>تسجيل الدخول إلى نظملي</h1>
      <p className="sub">
        ادخل بجوجل أو بالبريد اللي سجلت بيه — وفي الحالتين هيوصلك كود تحقق.
      </p>
      <GoogleAuthButton audience="teacher" label="الدخول بجوجل" note={false} />
      <div className="x-or">أو بالبريد وكلمة السر</div>
      <form onSubmit={handleSubmit} noValidate>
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
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">كلمة السر</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            required
          />
        </div>

        {passwordWasReset ? (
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
          <button type="submit" className="btn block violet" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                بيسجّل الدخول...
              </>
            ) : (
              "تسجيل الدخول ←"
            )}
          </button>
        </div>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".9rem" }}>
          نسيت كلمة السر؟ <Link href="/forgot-password">ابعت كود تحقق للبريد</Link>
        </p>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
          معندكش حساب؟ <Link href="/signup">اعمل حساب مدرس</Link>
        </p>
        <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
          جلستك محفوظة على جهازك بأمان، فمش هتعيد إدخال بياناتك كل مرة إلا لو سجّلت
          خروج.
        </p>
      </form>
    </div>
  );
}

export default LoginForm;
