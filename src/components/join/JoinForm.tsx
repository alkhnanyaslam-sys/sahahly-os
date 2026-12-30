"use client";

import { useState, type FormEvent } from "react";
import { IconTile } from "@/components/dashboard/TeacherUI";
import { DemoIcon, DemoSpinner } from "@/components/DemoIcon";

export default function JoinForm({ token, initialName = "", initialPhone = "", loggedIn = false }: { token: string; initialName?: string; initialPhone?: string; loggedIn?: boolean }) {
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
          <DemoIcon name="check-circle" size={28} />
        </span>
        <h2 className="mt-3 text-lg font-extrabold text-ink">طلبك وصل</h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          المدرس هيراجع الطلب. بعد الموافقة افتح حسابك: هتلاقي المجموعة باسم المدرس والمادة
          في «مدرسيني ومجموعاتي» وفي ملفك، وكودك عند المدرس مكتوب تحتها.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 px-5 py-6">
      <div className="flex items-center gap-3">
        <IconTile icon="userPlus" tone="teal" size="lg" />
        <div>
          <h2 className="text-base font-extrabold text-ink">طلب انضمام للمجموعة</h2>
          <p className="text-xs leading-5 text-ink-muted">المدرس بيراجع الطلب ويوافق أو يرفض بسبب</p>
        </div>
      </div>
      <label className="block">
        <span className="label">اسمك بالكامل</span>
        <input name="full_name" required minLength={3} maxLength={80} defaultValue={initialName} className="input mt-1.5 w-full" />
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
          defaultValue={initialPhone}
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
        {busy ? <DemoSpinner size={16} /> : <DemoIcon name="send" size={16} className="-scale-x-100" />}
        ابعت الطلب
      </button>
      <p className="text-center text-xs leading-6 text-ink-muted">
        {loggedIn
          ? "انت مسجل دخولك، فبعد موافقة المدرس المجموعة وكودك هيظهروا في حسابك على طول."
          : "سجّل دخولك بحساب الطالب الأول عشان بعد موافقة المدرس المجموعة وكودك يظهروا عندك. الطلب نفسه مش بيعمل حساب ولا بيدفع أي حاجة."}
      </p>
    </form>
  );
}
