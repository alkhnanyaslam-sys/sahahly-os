"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck, UserPlus } from "lucide-react";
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
          <span className="label">بريد الحساب المسجل</span>
          <input
            className="input"
            type="email"
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="label">الدور الإداري</span>
          <select
            className="input"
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
        <button type="button" className="btn btn-primary" onClick={assign} disabled={busy}>
          {busy ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <UserPlus size={16} aria-hidden="true" />
          )}
          تعيين الدور
        </button>
      </div>
      <p className="text-xs leading-6 text-ink-muted">
        {ADMIN_ROLE_DESCRIPTIONS[role]} التعيين بيشتغل فورًا وبيتسجل في سجل
        النشاط، والدخول من صفحة بوابة الإدارة بنفس حساب المنصة.
      </p>
      {message ? <div className="alert alert-success" role="status">{message}</div> : null}
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    </div>
  );
}

export function StaffRowActions({ row }: { row: StaffRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (row.isOwner) {
    return <span className="badge border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">المالك — لا يُعدَّل</span>;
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
        className="input max-w-52"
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
        className={row.isActive ? "btn btn-secondary" : "btn btn-primary"}
        disabled={busy}
        onClick={() => patch({ is_active: !row.isActive })}
      >
        {busy ? (
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        ) : (
          <ShieldCheck size={14} aria-hidden="true" />
        )}
        {row.isActive ? "تعطيل فوري" : "تفعيل"}
      </button>
      {error ? (
        <span className="text-xs font-bold text-danger-600" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
