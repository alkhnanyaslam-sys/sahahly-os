"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

export interface AssistantRow {
  id: string;
  name: string;
  email: string;
  role: "admin" | "grader" | "receptionist";
  created_at: string;
}

const ROLE_LABELS: Record<AssistantRow["role"], string> = {
  admin: "مساعد - مدير",
  grader: "مساعد - مصحح",
  receptionist: "مساعد - استقبال",
};

const ROLE_PERMISSIONS: Record<AssistantRow["role"], string> = {
  admin: "كل أقسام اللوحة تقريبًا، من غير فواتير الاشتراك والنمو وواتساب المدرس وإدارة المساعدين.",
  grader: "الرئيسية والتصحيح اليدوي وتحليل نقاط الضعف والتقارير والإعدادات فقط.",
  receptionist: "الرئيسية والطلاب وطلبات الانضمام والمجموعات والحضور والمدفوعات والإيصالات والإعدادات فقط.",
};

/**
 * صلاحيات المساعدين: إضافة بإيميله، وتغيير دوره، وإلغاء وصوله.
 * الصلاحيات نفسها مفروضة في الخادم حسب الدور، مش إخفاء أزرار بس.
 */
export default function AssistantsManager({ assistants }: { assistants: AssistantRow[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AssistantRow["role"]>("receptionist");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function call(method: string, body: Record<string, unknown>, busyKey: string, okText: string) {
    setBusy(busyKey);
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch("/api/teacher/assistants", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error || "مقدرناش نكمل العملية. جرّب تاني.");
        return false;
      }
      setFeedback(okText);
      router.refresh();
      return true;
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await call(
      "POST",
      { name: name.trim(), email: email.trim(), role },
      "add",
      "المساعد اتضاف. يدخل من تسجيل دخول المدرس بنفس الإيميل ده."
    );
    if (ok) {
      setName("");
      setEmail("");
    }
  }

  return (
    <SectionCard
      title="المساعدون وصلاحياتهم"
      subtitle="كل مساعد يدخل بإيميله، ودوره يحدد الأقسام اللي يقدر يوصلها فعليًا في الخادم"
      icon={ShieldCheck}
      tone="violet"
      bodyClassName="space-y-5 p-4 sm:p-5"
    >
      <div className="grid gap-3 md:grid-cols-3">
        {(Object.keys(ROLE_LABELS) as AssistantRow["role"][]).map((key) => (
          <article key={key} className="rounded-card border border-line bg-surface-raised px-4 py-3.5">
            <h3 className="text-sm font-extrabold text-ink">{ROLE_LABELS[key]}</h3>
            <p className="mt-1 text-[0.8125rem] leading-6 text-ink-muted">{ROLE_PERMISSIONS[key]}</p>
          </article>
        ))}
      </div>

      {assistants.length ? (
        <ul className="divide-y divide-line rounded-card border border-line">
          {assistants.map((assistant) => (
            <li key={assistant.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <AvatarInitials name={assistant.name} tone="violet" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-ink">{assistant.name}</span>
                <span className="block truncate text-xs text-ink-muted" dir="ltr">
                  {assistant.email}
                </span>
              </span>
              <StatusPill tone="violet">{ROLE_LABELS[assistant.role]}</StatusPill>
              <label className="sr-only" htmlFor={`assistant-role-${assistant.id}`}>
                دور {assistant.name}
              </label>
              <select
                id={`assistant-role-${assistant.id}`}
                className="input w-auto min-w-40"
                value={assistant.role}
                disabled={busy !== null}
                onChange={(event) =>
                  void call(
                    "PATCH",
                    { id: assistant.id, role: event.target.value },
                    assistant.id,
                    `صلاحية ${assistant.name} اتغيرت.`
                  )
                }
              >
                {(Object.keys(ROLE_LABELS) as AssistantRow["role"][]).map((key) => (
                  <option key={key} value={key}>
                    {ROLE_LABELS[key]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy !== null}
                aria-label={`إلغاء وصول ${assistant.name}`}
                className="flex size-11 items-center justify-center rounded-control border border-line text-ink-muted transition-colors hover:bg-danger-50 hover:text-danger-700 disabled:opacity-50"
                onClick={() => {
                  if (window.confirm(`تلغي وصول ${assistant.name} للوحة؟`)) {
                    void call("DELETE", { id: assistant.id }, assistant.id, "اتلغى وصول المساعد.");
                  }
                }}
              >
                {busy === assistant.id ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 size={16} aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={UsersRound}
          tone="violet"
          title="لسه مفيش مساعدين على حسابك"
          body="ضيف مساعدك بإيميله وحدد دوره، وهيشوف الأقسام المسموحة لدوره بس."
        />
      )}

      <form onSubmit={add} className="grid gap-3 border-t border-line pt-5 md:grid-cols-[1fr_1fr_auto_auto] md:items-end">
        <label className="block">
          <span className="label">اسم المساعد</span>
          <input
            className="input w-full"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="اسم المساعد"
            required
            minLength={2}
            maxLength={80}
          />
        </label>
        <label className="block">
          <span className="label">إيميل دخوله</span>
          <input
            className="input w-full text-left"
            dir="ltr"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="assistant@example.com"
            required
            autoComplete="off"
          />
        </label>
        <label className="block">
          <span className="label">الدور</span>
          <select
            className="input w-full min-w-44"
            value={role}
            onChange={(event) => setRole(event.target.value as AssistantRow["role"])}
          >
            {(Object.keys(ROLE_LABELS) as AssistantRow["role"][]).map((key) => (
              <option key={key} value={key}>
                {ROLE_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-primary px-4" disabled={busy !== null}>
          {busy === "add" ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus size={16} aria-hidden="true" />
          )}
          ضيف مساعد
        </button>
      </form>

      {error ? (
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="alert-success">
          {feedback}
        </p>
      ) : null}
    </SectionCard>
  );
}
