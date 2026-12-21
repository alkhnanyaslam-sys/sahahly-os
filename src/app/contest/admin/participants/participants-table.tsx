"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export interface ParticipantRowView {
  id: string;
  display_name: string;
  full_name: string;
  phone_masked: string;
  verified: boolean;
  track: string;
  system: string;
  governorate: string | null;
  center: string;
  status: string;
  created_at: string;
}

const TRACK_LABELS: Record<string, string> = {
  science: "علمي علوم",
  math: "علمي رياضة",
  literature: "أدبي",
};

const STATUS_LABELS: Record<string, string> = {
  registered: "مستني موافقة",
  active: "نشط",
  disqualified: "مستبعد",
  withdrawn: "منسحب",
};

const STATUS_TONE: Record<string, string> = {
  registered: "bg-amber-100 text-amber-800",
  active: "bg-emerald-100 text-emerald-800",
  disqualified: "bg-rose-100 text-rose-800",
  withdrawn: "bg-slate-100 text-slate-700",
};

export default function ParticipantsTable({ rows }: { rows: ParticipantRowView[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim();
    return rows.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        row.full_name.includes(needle) ||
        row.display_name.includes(needle) ||
        row.center.includes(needle) ||
        (row.governorate ?? "").includes(needle)
      );
    });
  }, [rows, query, statusFilter]);

  async function act(participant: ParticipantRowView, action: "approve" | "disqualify" | "withdraw" | "reactivate") {
    let reason = "";
    if (action === "disqualify" || action === "withdraw") {
      const input = window.prompt("سبب القرار (مطلوب في السجل):", "");
      if (input === null) return;
      reason = input.trim();
      if (reason.length < 3) {
        setError("اكتب سببًا واضحًا للقرار.");
        return;
      }
    }

    setBusyId(participant.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/contest/admin/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant_id: participant.id, action, reason }),
      });
      const payload = (await response.json()) as { error?: string; status?: string };
      if (!response.ok) {
        setError(payload.error ?? "مقدرناش نحفظ القرار.");
        return;
      }
      setNotice(`${participant.display_name}: ${STATUS_LABELS[payload.status ?? ""] ?? payload.status}`);
      router.refresh();
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ابحث بالاسم أو السنتر أو المحافظة"
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500 sm:w-72"
        />
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
        >
          <option value="all">كل الحالات</option>
          <option value="registered">مستني موافقة</option>
          <option value="active">نشط</option>
          <option value="disqualified">مستبعد</option>
          <option value="withdrawn">منسحب</option>
        </select>
        <span className="text-xs text-slate-500">
          {filtered.length} من {rows.length}
        </span>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{error}</p>
      ) : null}
      {notice ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
          مفيش مشاركين مطابقين للفلتر.
        </p>
      ) : (
        <ul className="space-y-2">
          {filtered.map((row) => (
            <li key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold">{row.display_name}</span>
                <span className="text-xs text-slate-500">{row.full_name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[row.status] ?? "bg-slate-100 text-slate-700"}`}>
                  {STATUS_LABELS[row.status] ?? row.status}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${row.verified ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-600"}`}>
                  {row.verified ? "رقمه متأكد" : "رقمه مش متأكد"}
                </span>
              </div>

              <p className="mt-2 text-xs leading-6 text-slate-600">
                {TRACK_LABELS[row.track] ?? row.track} · {row.system === "national_ar" ? "عربي" : "لغات"}
                {row.governorate ? ` · ${row.governorate}` : ""} · {row.center} · {row.phone_masked}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {row.status !== "active" ? (
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void act(row, "approve")}
                    className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-300"
                  >
                    اعتماد المشاركة
                  </button>
                ) : null}
                {row.status === "active" ? (
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void act(row, "disqualify")}
                    className="rounded-xl border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"
                  >
                    استبعاد
                  </button>
                ) : null}
                {row.status === "disqualified" || row.status === "withdrawn" ? (
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void act(row, "reactivate")}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
                  >
                    رجّع للمراجعة
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
