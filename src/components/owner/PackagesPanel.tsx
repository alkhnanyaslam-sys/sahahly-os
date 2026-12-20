"use client";

import { useEffect, useState } from "react";
import { Loader2, Power } from "lucide-react";

const LABELS: Record<string, Record<string, string>> = {
  teacher: { starter: "البداية", pro: "الاحتراف", center: "المؤسسات" },
  student: { free: "الباقة المجانية", smart: "المذاكرة الذكية", camp: "معسكر التفوق" },
};

interface PackageState {
  kind: "teacher" | "student";
  packages: { id: string; enabled: boolean }[];
}

/**
 * تشغيل وإيقاف الباقات من إعدادات المالك.
 *
 * الباقة المقفولة بتختفي من صفحة الأسعار وبتترفض في نفس اللحظة اللي بيتعمل فيها
 * الفعل، فالمالك والزائر بيشوفوا نفس الحقيقة. الإقفال بيسأل قبل ما ينفّذ.
 */
export default function PackagesPanel() {
  const [state, setState] = useState<PackageState[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/owner/packages", { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as { packages?: PackageState[] } | null;
        if (response.ok && body?.packages) setState(body.packages);
        else setError("مقدرناش نقرا حالة الباقات.");
      } catch {
        setError("مفيش اتصال.");
      }
    })();
  }, []);

  async function toggle(kind: "teacher" | "student", id: string, enabled: boolean) {
    if (!enabled) {
      const label = LABELS[kind]?.[id] ?? id;
      const ok = window.confirm(
        `إيقاف باقة ${label}؟ هتختفي من صفحة الأسعار، وأي حساب عليها هيتقفل لحد ما ترجّعها.`
      );
      if (!ok) return;
    }
    const key = `${kind}:${id}`;
    setBusy(key);
    setError(null);
    setSaved(null);
    try {
      const response = await fetch("/api/owner/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id, enabled }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; packages?: Record<string, Record<string, boolean>> }
        | null;
      if (!response.ok) {
        setError(body?.error ?? "مقدرناش نحفظ التغيير.");
        return;
      }
      setState((prev) =>
        prev
          ? prev.map((group) =>
              group.kind === kind
                ? { ...group, packages: group.packages.map((p) => (p.id === id ? { ...p, enabled } : p)) }
                : group
            )
          : prev
      );
      setSaved(`${LABELS[kind]?.[id] ?? id}: ${enabled ? "شغالة" : "مقفولة"}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-2xl border border-owner-line bg-white p-5">
      <h2 className="flex items-center gap-2 text-lg font-extrabold text-owner-ink">
        <Power size={18} aria-hidden="true" />
        الباقات
      </h2>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-owner-muted">
        كل باقة بتتقفل من هنا. الباقة المقفولة بتختفي من صفحة الأسعار وبتترفض في التطبيق، والحساب اللي
        عليه وصول كامل بيفضل شغال.
      </p>

      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-owner-danger-line bg-owner-danger-tint px-3 py-2 text-sm text-owner-danger">
          {error}
        </p>
      ) : null}
      {saved ? <p className="mt-3 text-xs font-semibold text-owner-success">{saved}</p> : null}

      {state === null ? (
        <p className="mt-4 text-sm text-owner-muted">بيتحمّل…</p>
      ) : (
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          {state.map((group) => (
            <div key={group.kind}>
              <h3 className="text-xs font-bold text-owner-body">
                {group.kind === "teacher" ? "باقات المدرس" : "باقات الطالب"}
              </h3>
              <ul className="mt-2 space-y-2">
                {group.packages.map((pkg) => {
                  const key = `${group.kind}:${pkg.id}`;
                  return (
                    <li
                      key={key}
                      className="flex items-center justify-between gap-3 rounded-xl border border-owner-line-soft px-3 py-2"
                    >
                      <span className="text-sm font-semibold text-owner-ink">
                        {LABELS[group.kind]?.[pkg.id] ?? pkg.id}
                      </span>
                      <button
                        type="button"
                        disabled={busy === key}
                        onClick={() => toggle(group.kind, pkg.id, !pkg.enabled)}
                        aria-pressed={pkg.enabled}
                        className={
                          pkg.enabled
                            ? "inline-flex min-h-9 items-center gap-1 rounded-lg bg-owner-success-tint px-3 text-xs font-bold text-owner-success hover:bg-owner-danger-tint hover:text-owner-danger"
                            : "inline-flex min-h-9 items-center gap-1 rounded-lg bg-owner-danger-tint px-3 text-xs font-bold text-owner-danger hover:bg-owner-success-tint hover:text-owner-success"
                        }
                      >
                        {busy === key ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : null}
                        {pkg.enabled ? "شغالة" : "مقفولة"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
