"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Send, UserPlus } from "lucide-react";
import { IconTile } from "@/components/dashboard/TeacherUI";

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
      <section className="card mt-6 px-5 py-8 text-center" role="status">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[var(--secondary-soft)] text-[var(--secondary)]" aria-hidden="true">
          <CheckCircle2 size={28} />
        </span>
        <h2 className="mt-3 text-lg font-extrabold text-ink">طلبك وصل</h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          المدرس هيراجع الطلب ويبلغك. لو محتاج تعدّل حاجة، كلّمه على واتساب.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 px-5 py-6">
      <div className="flex items-center gap-3">
        <IconTile icon={UserPlus} tone="teal" size="lg" />
        <div>
          <h2 className="text-base font-extrabold text-ink">طلب انضمام للمجموعة</h2>
          <p className="text-xs leading-5 text-ink-muted">المدرس بيراجع الطلب ويوافق أو يرفض بسبب</p>
        </div>
      </div>
      <label className="block">
        <span className="label">اسمك بالكامل</span>
        <input name="full_name" required minLength={3} maxLength={80} className="input mt-1.5 w-full" />
      </label>
      <label className="block">
        <span className="label">رقم ولي الأمر</span>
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
        <span className="label">تليفونك (اختياري)</span>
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
        <span className="label">الصف (اختياري)</span>
        <input name="grade" maxLength={40} className="input mt-1.5 w-full" placeholder="الثالث الإعدادي" />
      </label>
      <label className="block">
        <span className="label">ملاحظة للمدرس (اختياري)</span>
        <textarea name="note" rows={3} maxLength={300} className="input mt-1.5 w-full" />
      </label>

      {error ? (
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={busy} className="btn-primary w-full px-5 py-3">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" className="-scale-x-100" />}
        ابعت الطلب
      </button>
      <p className="text-center text-xs leading-6 text-ink-muted">
        الطلب مش بيعمل حساب ولا بيدفع أي حاجة. المدرس هو اللي بيوافق.
      </p>
    </form>
  );
}
