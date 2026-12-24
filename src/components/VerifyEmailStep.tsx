"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { DemoIcon } from "@/components/AuthShell";
import CodeBoxes from "@/components/CodeBoxes";
import { createClient } from "@/lib/supabase/client";

interface Props {
  email: string;
  token: string;
  password: string;
  next: string;
  buttonClassName?: string;
  /** بعد التأكيد والدخول: خطوة لاحقة داخل نفس الصفحة بدل التوجيه. */
  onVerified?: () => void;
}

/**
 * خطوة تأكيد البريد بشكل الديمو الحرفي (mail-ic + خانات كود +
 * «تأكيد وكمّل ←») مربوطة بكود الـ6 أرقام الحقيقي: الحساب مش
 * بيشتغل قبلها، وبعدها تسجيل دخول وتوجيه لصفحته. الديمو 4 خانات
 * تجريبية والحقيقي 6 — الشكل نفسه والعدد حسب الكود الفعلي.
 */
export default function VerifyEmailStep({
  email,
  token,
  password,
  next,
  onVerified,
}: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showFix, setShowFix] = useState(false);
  const [fixedEmail, setFixedEmail] = useState("");
  const [fixing, setFixing] = useState(false);
  const [shownEmail, setShownEmail] = useState(email);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!/^\d{6}$/.test(code.trim())) {
      setError("اكتب الكود 6 أرقام.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, code: code.trim() }),
      });

      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "الكود مش مظبوط. جرّب تاني.");
        setLoading(false);
        return;
      }

      const supabase = createClient();
      // الدخول بالإيميل المعروض الحالي: لو الطالب صحّح إيميله، الحساب
      // بقى على العنوان الجديد، والدخول بالقديم كان بيرفضه بعد التأكيد.
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: shownEmail.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        // حسابه اتأكد خلاص: نوديه لبوابته هو (طالب/مدرس) يدخل يدويًا،
        // مش لبوابة المدرس دايمًا فيتوه.
        router.replace(next.startsWith("/student") ? "/student/login" : "/login");
        return;
      }

      if (onVerified) {
        onVerified();
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setLoading(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      const response = await fetch("/api/auth/resend-code", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "مقدرناش نبعت كود جديد. جرّب تاني.");
        setResending(false);
        return;
      }
      setCooldown(60);
      setInfo("بعتنا كود جديد على بريدك.");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setResending(false);
    }
  }

  /** الإيميل غلط: بنغيّره على نفس الحساب ونبعت كود جديد على العنوان الصح. */
  async function fixEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(fixedEmail.trim())) {
      setError("الإيميل مش مظبوط.");
      return;
    }
    setFixing(true);
    try {
      const response = await fetch("/api/auth/correct-email", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email: fixedEmail.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; email?: string };
      if (!response.ok) {
        setError(body.error ?? "مقدرناش نغيّر الإيميل. جرّب تاني.");
        setFixing(false);
        return;
      }
      setShownEmail(body.email ?? fixedEmail.trim());
      setShowFix(false);
      setCooldown(60);
      setInfo("غيّرنا الإيميل وبعتنا كود جديد عليه.");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setFixing(false);
    }
  }

  return (
    <div>
      <div className="mail-ic">
        <DemoIcon name="mail" />
      </div>
      <h1 style={{ textAlign: "center" }}>
        تأكيد البريد الإلكتروني <DemoIcon name="mail" />
      </h1>
      <p className="sub">
        بعتنا رمز تأكيد من 6 أرقام إلى <b dir="ltr">{shownEmail}</b>
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <CodeBoxes code={code} onChange={setCode} disabled={loading} autoFocus />

        {/* الكود بيوصل من جيميل، وساعات جيميل بيحطه في السبام. بنقولها صريحة عشان محدش يقف. */}
        <p className="small muted" style={{ textAlign: "center" }}>
          مالقيتش الرسالة؟ بص في مجلد الرسائل غير المرغوب فيها (Spam أو Junk).
        </p>

        {error ? (
          <p role="alert" className="warn-strip">
            {error}
          </p>
        ) : null}
        {info ? (
          <p role="status" className="warn-strip" style={{ background: "var(--teal-soft)", borderColor: "#8fd8c8", color: "var(--teal-d)" }}>
            {info}
          </p>
        ) : null}

        <div className="ob-nav">
          <button type="submit" className="btn teal" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                بنتأكد…
              </>
            ) : (
              "تأكيد وكمّل ←"
            )}
          </button>
        </div>
      </form>

      <p className="small muted" style={{ textAlign: "center", marginTop: "1rem" }}>
        ما وصلكش الرمز؟{" "}
        <button
          type="button"
          onClick={resend}
          disabled={resending || cooldown > 0}
          style={{ color: "var(--blue)", fontWeight: 700, minHeight: 0 }}
        >
          {cooldown > 0 ? `ابعت تاني بعد ${cooldown} ثانية` : resending ? "بنبعت…" : "ابعت تاني"}
        </button>
      </p>

      {/*
        الإيميل الغلط بيسيب الحساب عالق للأبد: الكود بيروح لعنوان مش موجود.
        فالطريق ده بيسمح بتصحيح العنوان على نفس الحساب بدل ما يتقاله بص في بريدك.
      */}
      {showFix ? (
        <form onSubmit={fixEmail} style={{ marginTop: "1rem" }}>
          <div className="field">
            <label htmlFor="fixed-email">اكتب الإيميل الصح</label>
            <input
              id="fixed-email"
              type="email"
              dir="ltr"
              style={{ textAlign: "left" }}
              value={fixedEmail}
              onChange={(e) => setFixedEmail(e.target.value)}
              disabled={fixing}
              autoComplete="email"
            />
          </div>
          <button type="submit" className="btn line block" disabled={fixing}>
            {fixing ? "بنغيّر…" : "غيّر الإيميل وابعت كود جديد"}
          </button>
        </form>
      ) : (
        <p className="small muted" style={{ textAlign: "center", marginTop: ".5rem" }}>
          <button
            type="button"
            onClick={() => setShowFix(true)}
            style={{ color: "var(--blue)", fontWeight: 700, minHeight: 0 }}
          >
            الإيميل غلط؟ صحّحه
          </button>
        </p>
      )}
    </div>
  );
}
