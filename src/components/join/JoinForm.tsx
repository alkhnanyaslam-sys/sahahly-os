"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

export default function JoinForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/join/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: String(form.get("full_name") ?? ""),
          student_phone: String(form.get("student_phone") ?? ""),
          parent_phone: String(form.get("parent_phone") ?? ""),
          grade: String(form.get("grade") ?? ""),
          note: String(form.get("note") ?? ""),
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش نبعت الطلب. جرّب تاني.");
        return;
      }
      setDone(true);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="card mt-6 px-5 py-8 text-center">
        <CheckCircle2 size={28} className="mx-auto text-success-600" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-extrabold text-ink">طلبك وصل</h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          المدرس هيراجع الطلب ويبلغك. لو محتاج تعدّل حاجة، كلّمه على واتساب.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 px-5 py-6">
      <label className="block">
        <span className="text-sm font-bold text-ink">اسمك بالكامل</span>
        <input name="full_name" required minLength={3} maxLength={80} className="input mt-1.5 w-full" />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">رقم ولي الأمر</span>
        <input
          name="parent_phone"
          required
          inputMode="tel"
          dir="ltr"
          maxLength={20}
          className="input mt-1.5 w-full text-left"
          placeholder="01xxxxxxxxx"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">تليفونك (اختياري)</span>
        <input
          name="student_phone"
          inputMode="tel"
          dir="ltr"
          maxLength={20}
          className="input mt-1.5 w-full text-left"
          placeholder="01xxxxxxxxx"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">الصف (اختياري)</span>
        <input name="grade" maxLength={40} className="input mt-1.5 w-full" placeholder="الثالث الإعدادي" />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">ملاحظة للمدرس (اختياري)</span>
        <textarea name="note" rows={3} maxLength={300} className="input mt-1.5 w-full" />
      </label>

      {error ? (
        <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-sm text-danger-700">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={busy} className="btn-primary w-full px-5 py-3">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
        ابعت الطلب
      </button>
      <p className="text-center text-[11px] leading-6 text-ink-muted">
        الطلب مش بيعمل حساب ولا بيدفع أي حاجة. المدرس هو اللي بيوافق.
      </p>
    </form>
  );
}
