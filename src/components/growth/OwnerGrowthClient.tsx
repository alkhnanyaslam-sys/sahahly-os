"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface CommissionRow {
  id: string;
  teacherName: string;
  referralCode: string | null;
  paidAmount: number;
  commissionAmount: number;
  status: string;
  createdAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمدة",
  paid: "اتصرفت",
  cancelled: "ملغية",
};

export default function OwnerGrowthClient({ commissions }: { commissions: CommissionRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: string, action: "approve" | "mark_paid" | "cancel") {
    setBusy(id);
    setError(null);
    try {
      const response = await fetch("/api/owner/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commission_id: id, action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setError(data.error ?? "مقدرناش نحدّث العمولة.");
      else router.refresh();
    } catch {
      setError("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  if (!commissions.length) {
    return <p className="text-sm text-ink-muted">لسه مفيش عمولات — أول عمولة هتظهر بعد اعتماد دفع طالب جاي بكود مدرس.</p>;
  }

  return (
    <div className="space-y-3">
      {error ? <p role="alert" className="alert-warning px-3 py-2 text-sm font-semibold">{error}</p> : null}
      <ul className="divide-y divide-line">
        {commissions.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-bold text-ink">
                {row.teacherName}
                {row.referralCode ? <span dir="ltr" className="ms-2 text-ink-muted">{row.referralCode}</span> : null}
              </p>
              <p className="text-ink-muted">
                دفع الطالب {row.paidAmount.toLocaleString("en-US")} جنيه · عمولة{" "}
                {row.commissionAmount.toLocaleString("en-US")} جنيه · {STATUS_LABELS[row.status] ?? row.status}
              </p>
            </div>
            <div className="flex gap-2">
              {row.status === "pending" ? (
                <button type="button" disabled={busy === row.id} onClick={() => act(row.id, "approve")} className="btn btn-secondary px-3">
                  اعتمد
                </button>
              ) : null}
              {row.status === "approved" ? (
                <button type="button" disabled={busy === row.id} onClick={() => act(row.id, "mark_paid")} className="btn btn-secondary px-3">
                  علّم كاتصرفت
                </button>
              ) : null}
              {row.status === "pending" || row.status === "approved" ? (
                <button type="button" disabled={busy === row.id} onClick={() => act(row.id, "cancel")} className="btn btn-ghost px-3">
                  إلغاء
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
