"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";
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
    if (
      action === "stop" &&
      !window.confirm(`إيقاف وصول ${account.name}؟ الحساب هيتقفل لحد ما تفعّله تاني.`)
    ) {
      return;
    }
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
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}

      <div className="table-wrap">
        <table className="table-clean tabular-nums">
          <thead>
            <tr>
              <th scope="col">الحساب</th>
              <th scope="col">النوع</th>
              <th scope="col">اتسجل</th>
              <th scope="col">الحالة</th>
              <th scope="col">مفعّل لحد</th>
              <th scope="col">وصول كامل</th>
              <th scope="col">التفعيل</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => {
              const key = `${account.kind}:${account.id}`;
              const row = byKey.get(key) ?? null;
              const state = entitlementState(row);
              const tone =
                state.key === "active"
                  ? "badge-success"
                  : state.key === "expired" || state.key === "stopped"
                    ? "badge-danger"
                    : "badge-quiet";
              return (
                <tr key={key}>
                  <td className="px-4 py-3">
                    <span className="font-bold text-ink">{account.name}</span>
                    {account.detail ? (
                      <span className="mt-0.5 block text-xs text-ink-muted">{account.detail}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-ink-soft">
                    {account.kind === "teacher" ? "مدرس" : "طالب"}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{formatDateAr(account.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={tone}>
                      {state.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-soft">
                    {row?.ends_at ? formatDateAr(row.ends_at) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={busy === key}
                      onClick={() => toggleFullAccess(account, row?.full_access === true)}
                      className={
                        row?.full_access
                          ? "btn-secondary px-3 text-xs text-success-700 hover:bg-danger-50 hover:text-danger-700"
                          : "btn-secondary px-3 text-xs"
                      }
                    >
                      {row?.full_access ? "شغال — الغِه" : "امنح وصول كامل"}
                    </button>
                    {row?.full_access ? (
                      <span className="mt-1 block text-[10px] text-ink-muted">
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
                              ? "btn-secondary px-3 text-xs text-danger-700 hover:bg-danger-50"
                              : action === "month"
                                ? "btn-primary px-3 text-xs"
                                : "btn-secondary px-3 text-xs"
                          }
                        >
                          {busy === key ? <DemoIcon name="refresh" size={11} className="animate-spin" /> : null}
                          {label}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="empty-state border-0 bg-transparent py-10">
                    <p className="text-sm font-semibold">مفيش حسابات لسه.</p>
                  </div>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
