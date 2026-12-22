"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/** منح/تمديد استحقاق لحساب مختار من قائمة حقيقية (مدرسون وطلاب سناتر). */
export default function GrantForm({
  accounts,
}: {
  accounts: { id: string; kind: "teacher" | "student"; name: string }[];
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"teacher" | "student">("teacher");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const options = accounts.filter((a) => a.kind === kind);
  const selected = options.find((a) => a.name === label);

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
      setDone(`تم منح ${selected.name} ${action === "month" ? "شهر" : "3 شهور"}.`);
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
        <label className="block"><span className="label">نوع الحساب</span>
          <select className="input" value={kind} onChange={(e) => { setKind(e.target.value as "teacher" | "student"); setLabel(""); }}>
            <option value="teacher">مدرس</option>
            <option value="student">طالب سنتر</option>
          </select></label>
        <label className="block sm:col-span-2"><span className="label">الحساب</span>
          <input className="input" list="grant-accounts" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="اكتب الاسم واختر من القائمة…" />
          <datalist id="grant-accounts">
            {options.map((a) => <option key={a.id} value={a.name} />)}
          </datalist></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} className="btn btn-primary" onClick={() => void act("month")}>منح شهر</button>
        <button type="button" disabled={busy} className="btn btn-secondary" onClick={() => void act("quarter")}>منح 3 شهور</button>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-label="جارٍ التنفيذ" /> : null}
        <span className="text-xs text-ink-muted">طالب المنصة باقته بتتغير من صفحة تفاصيله (student_profiles.plan).</span>
      </div>
      {error ? <p className="alert alert-error mt-3 text-sm">{error}</p> : null}
      {done ? <p className="alert alert-success mt-3 text-sm">{done}</p> : null}
    </div>
  );
}
