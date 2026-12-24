"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DemoIcon } from "@/components/AuthShell";

/**
 * تعيين كلمة سر بعد دخول Google وكود التحقق — نافذة الديمو
 * حرفيًا (xPasswordModal): البريد المسجل مع شارة موثق، حقلا
 * كلمة سر، مؤشر قوة، حفظ + إظهار/إخفاء. مربوطة حقيقيًا بـ
 * Supabase updateUser فتقدر تدخل بالبريد كمان مش بجوجل بس.
 */
export default function SetPasswordStep({
  email,
  onDone,
}: {
  email: string;
  onDone: () => void;
}) {
  const [pass1, setPass1] = useState("");
  const [pass2, setPass2] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const strength =
    pass1.length < 8
      ? "قصيرة — كمّلها 8 على الأقل"
      : /[A-Z]/.test(pass1) && /\d/.test(pass1)
        ? "قوية ✓"
        : "مقبولة — زوّد رقم وحرف كبير تبقى أقوى";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (pass1.length < 8) {
      setError("كلمة السر قصيرة — خليها 8 حروف على الأقل");
      return;
    }
    if (pass1 !== pass2) {
      setError("كلمتا السر مش متطابقتين — راجعهما");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password: pass1,
        data: { password_set: true },
      });
      if (updateError) {
        setError("مقدرناش نعيّن كلمة السر دلوقتي. جرّب تاني.");
        setBusy(false);
        return;
      }
      onDone();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>
        <DemoIcon name="lock" /> تعيين كلمة سر لحسابك
      </h1>
      <p className="muted small" style={{ marginBottom: ".4rem" }}>
        البريد المسجل: <b dir="ltr">{email}</b>{" "}
        <span className="pill green">✓ موثق</span>
      </p>
      <p className="muted small" style={{ marginBottom: "1rem" }}>
        عيّن كلمة سر عشان تقدر تدخل بالبريد كمان، مش بجوجل بس.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="x-pass1">كلمة السر الجديدة (8 حروف على الأقل)</label>
          <input
            id="x-pass1"
            type={show ? "text" : "password"}
            placeholder="••••••••"
            autoComplete="new-password"
            value={pass1}
            onChange={(e) => setPass1(e.target.value)}
            disabled={busy}
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="x-pass2">تأكيد كلمة السر</label>
          <input
            id="x-pass2"
            type={show ? "text" : "password"}
            placeholder="••••••••"
            autoComplete="new-password"
            value={pass2}
            onChange={(e) => setPass2(e.target.value)}
            disabled={busy}
          />
        </div>
        <p className="small muted">قوة كلمة السر: {pass1 ? strength : "—"}</p>
        {error ? (
          <p role="alert" className="warn-strip">
            {error}
          </p>
        ) : null}
        <div
          style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: "1rem" }}
        >
          <button type="submit" className="btn" disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <DemoIcon name="check" />
            )}{" "}
            حفظ كلمة السر
          </button>
          <button type="button" className="ghost-btn" onClick={() => setShow((v) => !v)}>
            إظهار / إخفاء
          </button>
        </div>
      </form>
    </div>
  );
}
