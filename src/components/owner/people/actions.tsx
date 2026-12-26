"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";

/** إجراءات تفاعلية لصفحات الأشخاص: كلها بتكتب فعليًا عبر API المالك المدقق. */

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      return payload?.error ?? "مقدرناش ننفّذ الإجراء. جرّب تاني.";
    }
    return null;
  } catch {
    return "مفيش اتصال. جرّب تاني.";
  }
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  async function run(fn: () => Promise<string | null>, success: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err);
    else {
      setDone(success);
      router.refresh();
    }
  }
  return { busy, error, done, run };
}

function Feedback({ error, done }: { error: string | null; done: string | null }) {
  if (error) return <p className="nz-x-alert error mt-3 text-sm">{error}</p>;
  if (done) return <p className="nz-x-alert success mt-3 text-sm">{done}</p>;
  return null;
}

/** أزرار الاستحقاق عبر API الموجود /api/owner/entitlements (مدقق). */
export function EntitlementActions({
  kind,
  subjectId,
  fullAccess,
  stopped,
}: {
  kind: "teacher" | "student";
  subjectId: string;
  fullAccess: boolean;
  stopped: boolean;
}) {
  const { busy, error, done, run } = useAction();
  const act = (action: string, label: string) =>
    run(() => send("/api/owner/entitlements", "POST", { kind, subject_id: subjectId, action }), label);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="nz-x-btn sm" onClick={() => act("month", "تم التفعيل شهر.")}>
          فعّل شهر
        </button>
        <button type="button" disabled={busy} className="nz-x-ghost" onClick={() => act("quarter", "تم التفعيل 3 شهور.")}>
          فعّل 3 شهور
        </button>
        <button type="button" disabled={busy} className="nz-x-ghost" onClick={() => act("extend", "تم التمديد شهر.")}>
          مدّد شهر
        </button>
        {!stopped ? (
          <button
            type="button"
            disabled={busy}
            className="nz-x-btn sm"
            onClick={() => {
              if (window.confirm("إيقاف التفعيل عن الحساب ده؟")) void act("stop", "تم إيقاف التفعيل.");
            }}
          >
            أوقف التفعيل
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="nz-x-ghost"
          onClick={() => {
            if (fullAccess && !window.confirm("إلغاء الوصول الكامل؟ هيرجع لحدود باقته.")) return;
            void act(fullAccess ? "full_access_off" : "full_access", fullAccess ? "تم إلغاء الوصول الكامل." : "تم منح الوصول الكامل.");
          }}
        >
          {fullAccess ? "إلغاء الوصول الكامل" : "منح وصول كامل"}
        </button>
        {busy ? <DemoIcon name="refresh" className="h-5 w-5 animate-spin self-center" /> : null}
      </div>
      <Feedback error={error} done={done} />
    </div>
  );
}

export function TeacherEditForm({
  id,
  name,
  subject,
  phone,
  plan,
  subscriptionStatus,
  isSuspended,
}: {
  id: string;
  name: string;
  subject: string | null;
  phone: string | null;
  plan: string;
  subscriptionStatus: string;
  isSuspended: boolean;
}) {
  const { busy, error, done, run } = useAction();
  const [form, setForm] = useState({ name, subject: subject ?? "", phone: phone ?? "", plan, subscriptionStatus });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => send(`/api/owner/teachers/${id}`, "PATCH", { action: "update", ...form }), "تم حفظ بيانات المدرس.");
        }}
      >
        <label className="block"><span className="nz-x-label">الاسم</span>
          <input className="nz-x-input" value={form.name} onChange={set("name")} required maxLength={120} /></label>
        <label className="block"><span className="nz-x-label">المادة</span>
          <input className="nz-x-input" value={form.subject} onChange={set("subject")} maxLength={80} /></label>
        <label className="block"><span className="nz-x-label">الهاتف</span>
          <input className="nz-x-input" dir="ltr" value={form.phone} onChange={set("phone")} maxLength={20} /></label>
        <label className="block"><span className="nz-x-label">الباقة</span>
          <select className="nz-x-input" value={form.plan} onChange={set("plan")}>
            <option value="starter">البداية</option>
            <option value="pro">الاحتراف</option>
            <option value="center">السنتر والمؤسسات</option>
          </select></label>
        <label className="block"><span className="nz-x-label">حالة الاشتراك</span>
          <select className="nz-x-input" value={form.subscriptionStatus} onChange={set("subscriptionStatus")}>
            <option value="trial">تجريبي</option>
            <option value="active">نشط</option>
            <option value="expired">منتهي</option>
          </select></label>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={busy} className="nz-x-btn sm">حفظ</button>
          <button
            type="button"
            disabled={busy}
            className={isSuspended ? "nz-x-ghost" : "nz-x-btn sm"}
            onClick={() => {
              if (!isSuspended && !window.confirm(`تعطيل حساب ${name}؟ مش هيقدر يدخل المنصة لحد ما تفعّله تاني.`)) return;
              void run(
                () => send(`/api/owner/teachers/${id}`, "PATCH", { action: "suspend", suspended: !isSuspended }),
                isSuspended ? "تم تفعيل الحساب." : "تم تعطيل الحساب."
              );
            }}
          >
            {isSuspended ? "تفعيل الحساب" : "تعطيل الحساب"}
          </button>
        </div>
      </form>
      <Feedback error={error} done={done} />
    </div>
  );
}

export function StudentEditForm({
  userId,
  fullName,
  whatsapp,
  age,
  country,
  studyLanguage,
  plan,
}: {
  userId: string;
  fullName: string;
  whatsapp: string | null;
  age: number | null;
  country: string | null;
  studyLanguage: string | null;
  plan: string;
}) {
  const { busy, error, done, run } = useAction();
  const [form, setForm] = useState({
    fullName,
    whatsapp: whatsapp ?? "",
    age: age === null ? "" : String(age),
    country: country ?? "",
    studyLanguage: studyLanguage ?? "ar",
    plan,
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              send(`/api/owner/students/${userId}`, "PATCH", {
                action: "update",
                ...form,
                age: form.age === "" ? null : Number(form.age),
              }),
            "تم حفظ بيانات الطالب وباقته."
          );
        }}
      >
        <label className="block"><span className="nz-x-label">الاسم</span>
          <input className="nz-x-input" value={form.fullName} onChange={set("fullName")} required maxLength={120} /></label>
        <label className="block"><span className="nz-x-label">واتساب</span>
          <input className="nz-x-input" dir="ltr" value={form.whatsapp} onChange={set("whatsapp")} maxLength={20} /></label>
        <label className="block"><span className="nz-x-label">العمر</span>
          <input className="nz-x-input" type="number" min={5} max={99} value={form.age} onChange={set("age")} /></label>
        <label className="block"><span className="nz-x-label">الدولة</span>
          <input className="nz-x-input" value={form.country} onChange={set("country")} maxLength={60} /></label>
        <label className="block"><span className="nz-x-label">لغة الدراسة</span>
          <select className="nz-x-input" value={form.studyLanguage} onChange={set("studyLanguage")}>
            <option value="ar">العربية</option>
            <option value="en">الإنجليزية</option>
            <option value="fr">الفرنسية</option>
            <option value="de">الألمانية</option>
          </select></label>
        <label className="block"><span className="nz-x-label">الباقة (student_profiles.plan)</span>
          <select className="nz-x-input" value={form.plan} onChange={set("plan")}>
            <option value="free">الباقة المجانية</option>
            <option value="smart">المذاكرة الذكية</option>
            <option value="camp">معسكر التفوق</option>
          </select></label>
        <div className="flex items-end">
          <button type="submit" disabled={busy} className="nz-x-btn sm">حفظ</button>
        </div>
      </form>
      <Feedback error={error} done={done} />
    </div>
  );
}

/** ملاحظة إدارية بتتسجل في admin_audit_log. */
export function AdminNoteForm({ url, entityLabel }: { url: string; entityLabel: string }) {
  const { busy, error, done, run } = useAction();
  const [note, setNote] = useState("");
  return (
    <div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const err = await send(url, "PATCH", { action: "note", note });
            if (!err) setNote("");
            return err;
          }, `تم تسجيل الملاحظة على ${entityLabel}.`);
        }}
      >
        <label className="block min-w-64 flex-1"><span className="nz-x-label">ملاحظة إدارية</span>
          <input className="nz-x-input" value={note} onChange={(e) => setNote(e.target.value)} required maxLength={500} placeholder="اكتب ملاحظة تتسجل في سجل التدقيق…" /></label>
        <button type="submit" disabled={busy || !note.trim()} className="nz-x-ghost">تسجيل</button>
      </form>
      <Feedback error={error} done={done} />
    </div>
  );
}

/** تفعيل/إيقاف طالب سنتر (students.is_active). */
export function CenterStudentToggle({ id, name, isActive }: { id: string; name: string; isActive: boolean }) {
  const { busy, error, run } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        className={isActive ? "nz-x-ghost" : "nz-x-ghost"}
        onClick={() => {
          if (isActive && !window.confirm(`إيقاف الطالب ${name}؟`)) return;
          void run(
            () => send(`/api/owner/students/${id}`, "PATCH", { action: "center_active", isActive: !isActive }),
            isActive ? "تم الإيقاف." : "تم التفعيل."
          );
        }}
      >
        {isActive ? "إيقاف" : "تفعيل"}
      </button>
      {error ? <span className="text-xs font-bold nz-x-rose">{error}</span> : null}
    </span>
  );
}
