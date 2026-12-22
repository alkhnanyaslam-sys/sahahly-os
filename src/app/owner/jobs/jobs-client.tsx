"use client";

import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { formatNumber } from "@/lib/utils";

interface CleanupReport {
  dry_run?: boolean;
  deleted_anything?: boolean;
  retention_days?: number;
  scanned_approved_submissions?: number;
  candidates_count?: number;
  candidates_bytes?: number;
  candidates?: { submission_id: string; reason: string; byte_size: number }[];
  skipped_count?: number;
  skipped_reasons?: { submission_id: string; reason: string }[];
  note?: string;
  error?: string;
}

/** تقرير تنظيف الأوراق (dry-run) من الـAPI الموجود — قراءة فقط، مفيش حذف. */
export function CleanupDryRun() {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CleanupReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/cleanup", { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as CleanupReport | null;
      if (!response.ok) throw new Error(body?.error ?? "مقدرناش نشغّل تقرير التنظيف.");
      setReport(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" className="btn btn-secondary" onClick={run} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        تشغيل تقرير التنظيف (بدون حذف)
      </button>
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
      {report ? (
        <div className="space-y-2 text-sm leading-7 text-ink-soft">
          <p>
            اتفحص {formatNumber(report.scanned_approved_submissions ?? 0)} تسليم معتمد · مؤهل للحذف مستقبلًا{" "}
            {formatNumber(report.candidates_count ?? 0)} ملف ({formatNumber(Math.round((report.candidates_bytes ?? 0) / 1024))} كيلوبايت) ·
            مستبعد {formatNumber(report.skipped_count ?? 0)} · مدة الاحتفاظ {formatNumber(report.retention_days ?? 90)} يوم.
          </p>
          <p className="font-bold text-ink">{report.note}</p>
          {(report.candidates ?? []).length > 0 ? (
            <ul className="list-disc space-y-1 ps-5">
              {(report.candidates ?? []).slice(0, 10).map((candidate, index) => (
                <li key={index}>
                  {candidate.reason} — {formatNumber(Math.round(candidate.byte_size / 1024))} كيلوبايت
                </li>
              ))}
            </ul>
          ) : null}
          {(report.skipped_reasons ?? []).length > 0 ? (
            <details>
              <summary className="cursor-pointer font-bold text-ink">أسباب الاستبعاد (أول 20)</summary>
              <ul className="mt-1 list-disc space-y-1 ps-5">
                {(report.skipped_reasons ?? []).map((item, index) => (
                  <li key={index}>{item.reason}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
