"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck, Archive } from "lucide-react";
import { formatNumber } from "@/lib/utils";

interface BackupResponse {
  error?: string;
  file?: string;
  tables?: number;
  rows?: number;
  bytes?: number;
  pruned?: string[];
  lines?: number;
  tables_in_backup?: number;
  tables_expected?: number;
}

export function BackupActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: "run" | "verify") {
    if (action === "run") {
      const ok = window.confirm(
        "تشغيل نسخة احتياطية كاملة دلوقتي؟ هتقرأ كل الجداول المشمولة وتحفظ ملف جديد في مخزن النسخ، وممكن تاخد وقت. مفيش بيانات هتتعدل."
      );
      if (!ok) return;
    }
    setBusy(action);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as BackupResponse | null;
      if (!response.ok) throw new Error(body?.error ?? "الإجراء فشل.");
      if (action === "run") {
        setMessage(
          `اتعملت نسخة جديدة: ${body?.file ?? ""} — ${formatNumber(body?.rows ?? 0)} صف من ${formatNumber(body?.tables ?? 0)} جدول (${formatNumber(Math.round((body?.bytes ?? 0) / 1024))} كيلوبايت مضغوطة).`
        );
        router.refresh();
      } else {
        setMessage(
          `آخر نسخة (${body?.file ?? ""}) بتتقرأ وبتتفك بنجاح: ${formatNumber(body?.lines ?? 0)} صف، وجداولها ${formatNumber(body?.tables_in_backup ?? 0)} من ${formatNumber(body?.tables_expected ?? 0)} جدول متوقع.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => run("run")} disabled={busy !== null}>
          {busy === "run" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
          تشغيل نسخة دلوقتي
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => run("verify")} disabled={busy !== null}>
          {busy === "verify" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
          التحقق من آخر نسخة
        </button>
      </div>
      {message ? <div className="alert alert-success" role="status">{message}</div> : null}
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    </div>
  );
}
