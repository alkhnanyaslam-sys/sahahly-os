"use client";

import { useEffect, useState } from "react";
import { Activity, TriangleAlert } from "lucide-react";

type Status =
  | { state: "loading" }
  | { state: "ok"; maintenanceMode: boolean; registrationEnabled: boolean }
  | { state: "error" };

/**
 * حالة الخدمة الحقيقية من /api/platform/status (إعدادات المنصة):
 * صيانة/تسجيل مقفول بيبانوا زي ما هما، وفشل الفحص بيبان فشل —
 * مفيش «كل حاجة شغالة» وهمية.
 */
export default function ServiceStatus({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    fetch("/api/platform/status", { signal: AbortSignal.timeout(8000) })
      .then(async (res) => {
        if (!res.ok) throw new Error("status");
        const body = (await res.json()) as {
          maintenanceMode?: boolean;
          registrationEnabled?: boolean;
        };
        if (alive) {
          setStatus({
            state: "ok",
            maintenanceMode: body.maintenanceMode === true,
            registrationEnabled: body.registrationEnabled !== false,
          });
        }
      })
      .catch(() => {
        if (alive) setStatus({ state: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);

  const label =
    status.state === "loading"
      ? "بنفحص حالة الخدمة…"
      : status.state === "error"
        ? "مقدرناش نتحقق من حالة الخدمة دلوقتي"
        : status.maintenanceMode
          ? "المنصة تحت الصيانة مؤقتًا"
          : status.registrationEnabled
            ? "الخدمة شغالة والتسجيل مفتوح"
            : "الخدمة شغالة والتسجيل مقفول مؤقتًا";

  const tone =
    status.state === "ok" && !status.maintenanceMode
      ? "text-accent"
      : status.state === "loading"
        ? "text-ink-muted"
        : "text-warning-700 dark:text-warning-100";

  return (
    <p
      role="status"
      aria-live="polite"
      className={`inline-flex min-h-11 items-center gap-2 rounded-pill border border-line bg-surface px-3.5 text-caption font-bold ${tone} ${compact ? "" : "shadow-[0_4px_0_rgb(var(--line-strong))]"}`}
    >
      {status.state === "error" || (status.state === "ok" && status.maintenanceMode) ? (
        <TriangleAlert size={15} aria-hidden="true" />
      ) : (
        <Activity size={15} aria-hidden="true" />
      )}
      حالة الخدمة: {label}
    </p>
  );
}
