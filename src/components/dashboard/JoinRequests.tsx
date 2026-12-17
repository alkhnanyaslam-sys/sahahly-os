"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { formatDateTimeAr } from "@/lib/utils";

export interface JoinRequestRow {
  id: string;
  full_name: string;
  student_phone: string | null;
  parent_phone: string;
  grade: string | null;
  note: string | null;
  status: string;
  decision_note: string | null;
  created_at: string;
  group_id: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "مستني قرارك",
  approved: "اتقبل",
  rejected: "اترفض",
};

export default function JoinRequests({ initialRequests }: { initialRequests: JoinRequestRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function decide(id: string, action: "approve" | "reject", why?: string) {
    setBusy(id);
    setError(null);
    try {
      const response = await fetch("/api/join-requests/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: id, action, reason: why }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش ننفّذ الطلب. جرّب تاني.");
        return;
      }
      setRejectingId(null);
      setReason("");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  if (!initialRequests.length) {
    return (
      <section className="card px-5 py-8 text-center text-sm text-ink-soft">
        مفيش طلبات تقديم لسه. ابعت لينك المجموعة للطلاب وهتلاقي طلباتهم هنا.
      </section>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-sm text-danger-700">
          {error}
        </p>
      ) : null}

      {initialRequests.map((row) => (
        <article key={row.id} className="card px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-ink">{row.full_name}</h2>
              <p className="mt-1 text-xs leading-6 text-ink-muted">
                ولي الأمر: <span dir="ltr" className="font-latin">{row.parent_phone}</span>
                {row.student_phone ? (
                  <>
                    {" · "}الطالب: <span dir="ltr" className="font-latin">{row.student_phone}</span>
                  </>
                ) : null}
                {row.grade ? ` · ${row.grade}` : ""}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">وصل {formatDateTimeAr(row.created_at)}</p>
              {row.note ? <p className="mt-1.5 text-xs leading-6 text-ink-soft">{row.note}</p> : null}
            </div>
            <span
              className={
                row.status === "approved"
                  ? "badge-success"
                  : row.status === "rejected"
                    ? "badge-danger"
                    : "badge-warning"
              }
            >
              {STATUS_LABEL[row.status] ?? row.status}
            </span>
          </div>

          {row.status === "pending" ? (
            <div className="mt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-primary px-3 py-1.5"
                  disabled={busy === row.id}
                  onClick={() => decide(row.id, "approve")}
                >
                  {busy === row.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                  اقبل وضيفه
                </button>
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5"
                  disabled={busy === row.id}
                  onClick={() => {
                    setRejectingId(row.id);
                    setReason("");
                  }}
                >
                  <X size={14} aria-hidden="true" />
                  ارفض
                </button>
              </div>

              {rejectingId === row.id ? (
                <div className="mt-2 rounded-xl border border-line bg-surface-muted p-2">
                  <label htmlFor={`join-reason-${row.id}`} className="text-[11px] font-bold text-ink-soft">
                    سبب الرفض
                  </label>
                  <textarea
                    id={`join-reason-${row.id}`}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={2}
                    maxLength={300}
                    className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-xs text-ink"
                    placeholder="مثال: المجموعة كاملة، أو الأرقام مش مظبوطة"
                  />
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    <button type="button" className="btn-secondary px-2.5 py-1.5" onClick={() => setRejectingId(null)}>
                      تراجع
                    </button>
                    <button
                      type="button"
                      className="btn-primary px-2.5 py-1.5"
                      disabled={busy === row.id || reason.trim().length < 3}
                      onClick={() => decide(row.id, "reject", reason.trim())}
                    >
                      أرسل الرفض
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : row.decision_note ? (
            <p className="mt-2 text-[11px] font-semibold text-danger-700">سبب الرفض: {row.decision_note}</p>
          ) : null}
        </article>
      ))}
    </div>
  );
}
