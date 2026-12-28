"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { formatEGP } from "@/lib/utils";
import { commissionEffectiveStatus } from "@/lib/growth";

export interface CommissionRow {
  id: string;
  teacherName: string;
  referralCode: string | null;
  paidAmount: number;
  commissionAmount: number;
  status: string;
  eligibleAt?: string | null;
  createdAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  deferred: "مؤجلة لسه ما استحققتش",
  payable: "مستحقة قابلة للصرف",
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
    return (
      <SectionCard title="عمولات المدرسين" icon="coins" tone="teal">
        <EmptyState icon="coins" tone="teal" title="لسه مفيش عمولات" body="أول عمولة هتظهر بعد اعتماد دفع طالب جاي بكود مدرس." />
      </SectionCard>
    );
  }

  return (
    <SectionCard title="عمولات المدرسين" subtitle="اعتماد وصرف عمولات أكواد المدرسين" icon="coins" tone="teal" bodyClassName="space-y-3 p-4 sm:p-5">
      {error ? <p role="alert" className="nz-x-alert warning px-3 py-2 text-sm font-semibold">{error}</p> : null}
      <ul className="divide-y nz-x-divide">
        {commissions.map((row) => { const effective = commissionEffectiveStatus(row.status, row.eligibleAt); return (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="flex items-center gap-3">
              <AvatarInitials name={row.teacherName} tone="teal" />
              <div>
              <p className="font-extrabold nz-x-ink">
                {row.teacherName}
                {row.referralCode ? <span dir="ltr" className="ms-2 nz-x-muted">{row.referralCode}</span> : null}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 nz-x-muted">
                <span>دفع الطالب {formatEGP(row.paidAmount)} · عمولة {formatEGP(row.commissionAmount)}</span>
                <StatusPill tone={row.status === "paid" ? "success" : row.status === "approved" ? "blue" : row.status === "cancelled" ? "danger" : "amber"}>
                  {STATUS_LABELS[effective] ?? effective}{effective === "deferred" && row.eligibleAt ? ` · تستحق ${row.eligibleAt.slice(0, 10)}` : ""}
                </StatusPill>
              </p>
              </div>
            </div>
            <div className="flex gap-2">
              {row.status === "pending" ? (
                <button type="button" disabled={busy === row.id || effective === "deferred"} onClick={() => act(row.id, "approve")} className="nz-x-ghost px-3 disabled:opacity-50">
                  اعتمد
                </button>
              ) : null}
              {row.status === "approved" ? (
                <button type="button" disabled={busy === row.id} onClick={() => act(row.id, "mark_paid")} className="nz-x-ghost px-3">
                  علّم كاتصرفت
                </button>
              ) : null}
              {row.status === "pending" || row.status === "approved" ? (
                <button type="button" disabled={busy === row.id} onClick={() => act(row.id, "cancel")} className="nz-x-ghost px-3">
                  إلغاء
                </button>
              ) : null}
            </div>
          </li>
        ); })}
      </ul>
    </SectionCard>
  );
}
