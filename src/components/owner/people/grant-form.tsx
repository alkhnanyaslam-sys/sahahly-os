"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";

type GrantAccount = {
  id: string;
  kind: "teacher" | "student";
  name: string;
  /** مميّز يفرّق الأسماء المتكررة: هاتف المدرس، أو هاتف/كود طالب السنتر. */
  detail: string | null;
};

/**
 * منح/تمديد استحقاق لحساب مختار من قائمة حقيقية (مدرسون وطلاب سناتر).
 *
 * الاختيار بالمعرّف (id) حصرًا، لا بالاسم المعروض: أسماء مكررة كانت
 * تمنح أول حساب مطابق بالاسم. كل خيار يعرض مميّزًا (هاتف/كود + آخر
 * المعرّف)، والمنح لا يتنفّذ إلا بعد تأكيد يعرض الحساب المحدد بالكامل.
 */
export default function GrantForm({ accounts }: { accounts: GrantAccount[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<"teacher" | "student">("teacher");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [pending, setPending] = useState<"month" | "quarter" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const options = accounts.filter((a) => a.kind === kind);
  const q = query.trim().toLowerCase();
  const visible = q
    ? options.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.detail ?? "").toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q)
      )
    : options;
  const selected = options.find((a) => a.id === selectedId) ?? null;
  const duplicateNames = selected
    ? options.filter((a) => a.name === selected.name).length
    : 0;

  function describe(a: GrantAccount): string {
    return [a.name, a.detail, `#${a.id.slice(-6)}`].filter(Boolean).join(" — ");
  }

  async function act(action: "month" | "quarter") {
    if (!selected) {
      setError("اختر حسابًا من القائمة الأول.");
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch("/api/owner/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, subject_id: selected.id, action }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش ننفّذ المنح. جرّب تاني.");
        return;
      }
      setDone(`تم منح ${describe(selected)} ${action === "month" ? "شهر" : "3 شهور"}.`);
      setPending(null);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block"><span className="nz-x-label">نوع الحساب</span>
          <select className="nz-x-input" value={kind} onChange={(e) => { setKind(e.target.value as "teacher" | "student"); setQuery(""); setSelectedId(""); setPending(null); }}>
            <option value="teacher">مدرس</option>
            <option value="student">طالب سنتر</option>
          </select></label>
        <label className="block"><span className="nz-x-label">بحث (اسم / هاتف / كود)</span>
          <input className="nz-x-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="صفِّ القائمة…" /></label>
        <label className="block"><span className="nz-x-label">الحساب</span>
          <select className="nz-x-input" value={selectedId} onChange={(e) => { setSelectedId(e.target.value); setPending(null); setDone(null); }}>
            <option value="">اختر الحساب…</option>
            {visible.map((a) => <option key={a.id} value={a.id}>{describe(a)}</option>)}
          </select></label>
      </div>
      {selected ? (
        <p className="mt-3 text-xs nz-x-muted">
          المحدد: {selected.name}
          {selected.detail ? ` • ${selected.detail}` : ""} • المعرّف: <span dir="ltr">{selected.id}</span>
          {duplicateNames > 1 ? ` — تنبيه: فيه ${duplicateNames} حسابات بنفس الاسم، تأكد من الهاتف/الكود.` : ""}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !selected} className="nz-x-btn sm" onClick={() => setPending("month")}>منح شهر</button>
        <button type="button" disabled={busy || !selected} className="nz-x-ghost" onClick={() => setPending("quarter")}>منح 3 شهور</button>
        {busy ? <DemoIcon name="refresh" className="h-5 w-5 animate-spin" /> : null}
        <span className="text-xs nz-x-muted">طالب المنصة باقته بتتغير من صفحة تفاصيله (student_profiles.plan).</span>
      </div>
      {pending && selected ? (
        <div className="nz-x-alert warning mt-3 text-sm" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <p>
            تأكيد المنح: {pending === "month" ? "شهر" : "3 شهور"} لـ{kind === "teacher" ? "المدرس" : "طالب السنتر"}{" "}
            «{selected.name}»{selected.detail ? ` (${selected.detail})` : ""} — المعرّف <span dir="ltr">{selected.id}</span>؟
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="nz-x-btn sm" onClick={() => void act(pending)}>تأكيد المنح</button>
            <button type="button" disabled={busy} className="nz-x-ghost" onClick={() => setPending(null)}>إلغاء</button>
          </div>
        </div>
      ) : null}
      {error ? <p className="nz-x-alert error mt-3 text-sm">{error}</p> : null}
      {done ? <p className="nz-x-alert success mt-3 text-sm">{done}</p> : null}
    </div>
  );
}
