"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { formatDateAr } from "@/lib/utils";
import { entitlementState, type EntitlementRow } from "@/lib/entitlements";

export interface OwnerAccount {
  id: string;
  kind: "teacher" | "student";
  name: string;
  detail: string | null;
  createdAt: string;
}

const ACTIONS: { action: "month" | "quarter" | "extend" | "stop"; label: string }[] = [
  { action: "month", label: "فعّل شهر" },
  { action: "quarter", label: "فعّل 3 شهور" },
  { action: "extend", label: "مدّد شهر" },
  { action: "stop", label: "أوقف" },
];

export default function EntitlementsTable({
  accounts,
  entitlements,
}: {
  accounts: OwnerAccount[];
  entitlements: EntitlementRow[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byKey = new Map(entitlements.map((row) => [`${row.kind}:${row.subject_id}`, row]));

  async function act(account: OwnerAccount, action: string) {
    setBusy(`${account.kind}:${account.id}`);
    setError(null);
    try {
      const response = await fetch("/api/owner/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: account.kind, subject_id: account.id, action }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش ننفّذ التفعيل. جرّب تاني.");
        return;
      }
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  async function toggleFullAccess(account: OwnerAccount, current: boolean) {
    if (current) {
      const ok = window.confirm(
        `إلغاء الوصول الكامل عن ${account.name}؟ هيرجع لحدود باقته زي أي حساب تاني.`
      );
      if (!ok) return;
    }
    const key = `${account.kind}:${account.id}`;
    setBusy(key);
    setError(null);
    try {
      const response = await fetch("/api/owner/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: account.kind,
          subject_id: account.id,
          action: current ? "full_access_off" : "full_access",
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش نحفظ التغيير. جرّب تاني.");
        return;
      }
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="rounded-xl border border-owner-danger-line bg-owner-danger-tint px-3 py-2 text-sm text-owner-danger">
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-owner-line bg-white">
        <table className="w-full text-right text-sm">
          <thead className="bg-owner-surface-muted text-xs font-bold text-owner-body">
            <tr>
              <th className="px-4 py-3">الحساب</th>
              <th className="px-4 py-3">النوع</th>
              <th className="px-4 py-3">اتسجل</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">مفعّل لحد</th>
              <th className="px-4 py-3">وصول كامل</th>
              <th className="px-4 py-3">التفعيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-owner-line-soft">
            {accounts.map((account) => {
              const key = `${account.kind}:${account.id}`;
              const row = byKey.get(key) ?? null;
              const state = entitlementState(row);
              const tone =
                state.key === "active"
                  ? "bg-owner-success-tint text-owner-success"
                  : state.key === "expired" || state.key === "stopped"
                    ? "bg-owner-danger-tint text-owner-danger"
                    : "bg-owner-surface-muted text-owner-body";
              return (
                <tr key={key}>
                  <td className="px-4 py-3">
                    <span className="font-bold text-owner-ink">{account.name}</span>
                    {account.detail ? (
                      <span className="mt-0.5 block text-[11px] text-owner-muted">{account.detail}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-owner-body">
                    {account.kind === "teacher" ? "مدرس" : "طالب"}
                  </td>
                  <td className="px-4 py-3 text-xs text-owner-muted">{formatDateAr(account.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${tone}`}>
                      {state.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-owner-body">
                    {row?.ends_at ? formatDateAr(row.ends_at) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={busy === key}
                      onClick={() => toggleFullAccess(account, row?.full_access === true)}
                      className={
                        row?.full_access
                          ? "inline-flex items-center gap-1 rounded-lg bg-owner-success-tint px-2 py-1 text-[11px] font-bold text-owner-success hover:bg-owner-danger-tint hover:text-owner-danger"
                          : "inline-flex items-center gap-1 rounded-lg border border-owner-line bg-white px-2 py-1 text-[11px] font-bold text-owner-body hover:bg-owner-surface-muted"
                      }
                    >
                      {row?.full_access ? "شغال — الغِه" : "امنح وصول كامل"}
                    </button>
                    {row?.full_access ? (
                      <span className="mt-1 block text-[10px] text-owner-muted">
                        {row?.granted_by ? `منحه: ${row.granted_by}` : "ممنوح"}
                        {row?.updated_at ? ` · ${formatDateAr(row.updated_at)}` : ""}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {ACTIONS.map(({ action, label }) => (
                        <button
                          key={action}
                          type="button"
                          disabled={busy === key}
                          onClick={() => act(account, action)}
                          className={
                            action === "stop"
                              ? "inline-flex items-center gap-1 rounded-lg border border-owner-line bg-white px-2 py-1 text-[11px] font-bold text-owner-danger hover:bg-owner-danger-tint"
                              : "inline-flex items-center gap-1 rounded-lg bg-owner-brand px-2 py-1 text-[11px] font-bold text-white hover:bg-owner-brand-deep"
                          }
                        >
                          {busy === key ? <Loader2 size={11} className="animate-spin" aria-hidden="true" /> : null}
                          {label}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
