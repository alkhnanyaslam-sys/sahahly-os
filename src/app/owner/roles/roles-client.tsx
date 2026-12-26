"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";
import {
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  ASSIGNABLE_ADMIN_ROLES,
  type AssignableAdminRole,
} from "@/lib/admin-roles";

export interface StaffRow {
  userId: string;
  email: string;
  role: string | null;
  isActive: boolean;
  isOwner: boolean;
  createdAt: string | null;
}

export function AssignRoleForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AssignableAdminRole>("reviewer");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function assign() {
    if (!email.trim()) {
      setError("اكتب بريد الحساب المسجل على المنصة.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), role, is_active: true }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) throw new Error(body?.error ?? "التعيين فشل.");
      setMessage(
        `اتعيّن دور «${ADMIN_ROLE_LABELS[role]}» لـ ${email.trim()}. يقدر يدخل من بوابة الإدارة بنفس بريده وكلمة سره.`
      );
      setEmail("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_220px_auto] sm:items-end">
        <label className="block">
          <span className="nz-x-label">بريد الحساب المسجل</span>
          <input
            className="nz-x-input"
            type="email"
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="nz-x-label">الدور الإداري</span>
          <select
            className="nz-x-input"
            value={role}
            onChange={(e) => setRole(e.target.value as AssignableAdminRole)}
          >
            {ASSIGNABLE_ADMIN_ROLES.map((item) => (
              <option key={item} value={item}>
                {ADMIN_ROLE_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="nz-x-btn sm" onClick={assign} disabled={busy}>
          {busy ? (
            <DemoIcon name="refresh" size={16} className="animate-spin" />
          ) : (
            <DemoIcon name="users" size={16} />
          )}
          تعيين الدور
        </button>
      </div>
      <p className="text-xs leading-6 nz-x-muted">
        {ADMIN_ROLE_DESCRIPTIONS[role]} التعيين بيشتغل فورًا وبيتسجل في سجل
        النشاط، والدخول من صفحة بوابة الإدارة بنفس حساب المنصة.
      </p>
      {message ? <div className="nz-x-alert success" role="status">{message}</div> : null}
      {error ? <div className="nz-x-alert error" role="alert">{error}</div> : null}
    </div>
  );
}

export function StaffRowActions({ row }: { row: StaffRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (row.isOwner) {
    return <span className="nz-x-line-blue nz-x-bg-blue-soft nz-x-blue-d">المالك — لا يُعدَّل</span>;
  }

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: row.userId, ...body }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) throw new Error(data?.error ?? "التعديل فشل.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="nz-x-input max-w-52"
        aria-label={`دور ${row.email}`}
        value={row.role ?? "reviewer"}
        disabled={busy}
        onChange={(e) => patch({ role: e.target.value })}
      >
        {ASSIGNABLE_ADMIN_ROLES.map((item) => (
          <option key={item} value={item}>
            {ADMIN_ROLE_LABELS[item]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={row.isActive ? "nz-x-ghost" : "nz-x-btn sm"}
        disabled={busy}
        onClick={() => patch({ is_active: !row.isActive })}
      >
        {busy ? (
          <DemoIcon name="refresh" size={14} className="animate-spin" />
        ) : (
          <DemoIcon name="shield" size={14} />
        )}
        {row.isActive ? "تعطيل فوري" : "تفعيل"}
      </button>
      {error ? (
        <span className="text-xs font-bold nz-x-rose" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
