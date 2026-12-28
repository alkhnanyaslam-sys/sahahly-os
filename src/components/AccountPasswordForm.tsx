"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { DemoIcon, DemoSpinner } from "@/components/DemoIcon";

/**
 * تعيين/تغيير كلمة السر من الحساب: اللي دخل بـGoogle يقدر يعيّن
 * كلمة سر لأول مرة ويدخل بيها بعد كده، واللي عنده كلمة سر يغيّرها
 * بعد تأكيد الحالية. التحديث عبر جلسة Supabase نفسها (updateUser).
 */
export default function AccountPasswordForm({ email }: { email: string | null }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setDone(false);
    if (next.length < 8) return setError("كلمة السر الجديدة 8 حروف على الأقل.");
    if (next !== confirm) return setError("كلمة السر الجديدة وتأكيدها مش زي بعض.");
    if (current && current === next)
      return setError("كلمة السر الجديدة لازم تختلف عن الحالية.");

    setBusy(true);
    try {
      const supabase = createClient();
      // الحالية اختيارية بس للي دخل بـGoogle ولسه ما عيّنش كلمة سر
      // (مفيش هوية بريد). اللي عنده كلمة سر وسيبها فاضية كان بيغيّرها
      // بالجلسة وحدها، فجلسة مسروقة/منسية تتحول لاستيلاء كامل.
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const hasPasswordIdentity = (user?.identities ?? []).some(
        (identity) => identity.provider === "email"
      );
      if (hasPasswordIdentity && !current) {
        setError("اكتب كلمة السر الحالية الأول عشان تغيّرها.");
        setBusy(false);
        return;
      }
      if (current && email) {
        const { error: verifyError } = await supabase.auth.signInWithPassword({
          email,
          password: current,
        });
        if (verifyError) {
          setError("كلمة السر الحالية مش صح.");
          setBusy(false);
          return;
        }
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password: next,
      });
      if (updateError) {
        setError("مقدرناش نغيّر كلمة السر دلوقتي. جرّب تاني بعد شوية.");
        setBusy(false);
        return;
      }
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="current-password" className="label">
          كلمة السر الحالية <span className="font-medium text-ink-muted">(لو عندك واحدة)</span>
        </label>
        <input
          id="current-password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          className="input text-left"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          disabled={busy}
        />
        <p className="mt-1 text-xs leading-5 text-ink-muted">
          دخلت بـGoogle وماعندكش كلمة سر؟ سيبها فاضية وعيّن واحدة جديدة تحت.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-password" className="label">كلمة السر الجديدة</label>
          <input
            id="new-password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            className="input text-left"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={busy}
          />
        </div>
        <div>
          <label htmlFor="confirm-password" className="label">تأكيد كلمة السر</label>
          <input
            id="confirm-password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            className="input text-left"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={busy}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="alert-error">
          <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      {done ? (
        <p role="status" className="alert-success">
          <DemoIcon name="check-circle" size={16} className="mt-0.5 shrink-0" />
          <span>كلمة السر اتحفظت. تقدر تدخل بيها مع بريدك المسجل من أي جهاز.</span>
        </p>
      ) : null}
      <button type="submit" className="btn-primary min-h-11 px-6" disabled={busy}>
        {busy ? (
          <>
            <DemoSpinner size={16} />
            بيحفظ…
          </>
        ) : (
          "حفظ كلمة السر"
        )}
      </button>
    </form>
  );
}
