"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export interface ReviewRowView {
  id: string;
  file: string;
  participant: string;
  subject: string | null;
  chapter: string | null;
  lesson: string | null;
  quality: number | null;
  clarity: number | null;
  completeness: number | null;
  confidence: number | null;
  evidence: string[];
  warnings: string[];
  text_state: string;
  review_status: string;
  rejection_reason: string | null;
  created_at: string;
}

const STATUS_LABELS: Record<string, string> = {
  pending: "مستني مراجعة",
  needs_review: "محتاج مراجعة",
  approved: "معتمد",
  rejected: "مرفوض",
  duplicate: "مكرر",
};

const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  needs_review: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  duplicate: "bg-slate-200 text-slate-700",
};

const TEXT_STATE: Record<string, string> = {
  pending: "لسه ما اتقراش",
  ok: "النص مقروء",
  scanned: "صعب القراءة",
  failed: "فشلت القراءة",
};

export default function ReviewTable({ rows }: { rows: ReviewRowView[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState("open");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === "all") return rows;
    if (filter === "open") {
      return rows.filter((row) => row.review_status === "pending" || row.review_status === "needs_review");
    }
    return rows.filter((row) => row.review_status === filter);
  }, [rows, filter]);

  async function decide(row: ReviewRowView, decision: "approve" | "reject" | "needs_more_review") {
    let rejection_reason: string | undefined;
    let notes: string | undefined;

    if (decision === "reject") {
      const input = window.prompt("سبب الرفض (بيظهر للطالب):", "");
      if (input === null) return;
      rejection_reason = input.trim();
      if (rejection_reason.length < 3) {
        setError("اكتب سبب رفض واضح.");
        return;
      }
    }
    if (decision === "needs_more_review") {
      const input = window.prompt("ملاحظة للمراجعة (اختياري):", "");
      notes = input?.trim() || undefined;
    }

    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/contest/admin/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ upload_id: row.id, decision, rejection_reason, notes }),
      });
      const payload = (await response.json()) as { error?: string; points?: number };
      if (!response.ok) {
        setError(payload.error ?? "مقدرناش نحفظ القرار.");
        return;
      }
      setNotice(
        decision === "approve"
          ? `${row.file}: اتعتمد، +${payload.points ?? 0} نقطة، والأسئلة هتتولّد في الخلفية.`
          : `${row.file}: ${decision === "reject" ? "اترفض" : "رجع للمراجعة"}`
      );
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
        {[
          { value: "open", label: "المفتوح" },
          { value: "approved", label: "المعتمد" },
          { value: "rejected", label: "المرفوض" },
          { value: "all", label: "الكل" },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setFilter(tab.value)}
            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
              filter === tab.value ? "bg-sky-600 text-white" : "border border-slate-300 text-slate-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
        <span className="text-xs text-slate-500">{filtered.length} ملفًا</span>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
          مفيش ملفات في الفلتر ده.
        </p>
      ) : (
        <ul className="space-y-2">
          {filtered.map((row) => (
            <li key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="max-w-full truncate text-sm font-extrabold">{row.file}</span>
                <span className="text-xs text-slate-500">{row.participant}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    STATUS_TONE[row.review_status] ?? "bg-slate-100"
                  }`}
                >
                  {STATUS_LABELS[row.review_status] ?? row.review_status}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  {TEXT_STATE[row.text_state] ?? row.text_state}
                </span>
              </div>

              <p className="mt-2 text-xs leading-6 text-slate-600">
                {row.subject ?? "بلا مادة"}
                {row.chapter ? ` · ${row.chapter}` : ""}
                {row.lesson ? ` · ${row.lesson}` : ""}
                {row.quality !== null ? ` · جودة ${row.quality}` : ""}
                {row.clarity !== null ? ` · وضوح ${row.clarity}` : ""}
                {row.completeness !== null ? ` · اكتمال ${row.completeness}` : ""}
                {row.confidence !== null ? ` · ثقة ${Math.round(row.confidence * 100)}%` : ""}
              </p>

              {row.evidence.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-slate-500">
                  {row.evidence.map((line, index) => (
                    <li key={index}>• {line}</li>
                  ))}
                </ul>
              ) : null}

              {row.warnings.length > 0 ? (
                <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {row.warnings.join(" · ")}
                </p>
              ) : null}

              {row.rejection_reason ? (
                <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  سبب الرفض: {row.rejection_reason}
                </p>
              ) : null}

              {row.review_status !== "approved" && row.review_status !== "duplicate" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === row.id || row.text_state === "failed"}
                    onClick={() => void decide(row, "approve")}
                    className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-300"
                  >
                    اعتماد
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void decide(row, "needs_more_review")}
                    className="rounded-xl border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50"
                  >
                    محتاج مراجعة
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void decide(row, "reject")}
                    className="rounded-xl border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"
                  >
                    رفض
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
