"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck, Archive, OctagonPause } from "lucide-react";
import { formatNumber } from "@/lib/utils";

interface BackupResponse {
  error?: string;
  runId?: string;
  status?: string;
  complete?: boolean;
  tables?: number;
  tablesDone?: number;
  tablesFailed?: number;
  rows?: number;
  bytes?: number;
  parts?: number;
  currentTable?: string | null;
  checkedParts?: number;
  totalParts?: number;
  checkedRows?: number;
}

/**
 * تشغيل النسخة المجزأة من الواجهة: حلقة استدعاءات، كل استدعاء ميزانية
 * خادمية واحدة (~45 ثانية)، لحد الاكتمال أو الإيقاف اليدوي أو خطأ عابر
 * (تشبع قاعدة) — وفي كل الحالات التقدم محفوظ ويُستأنف من نفس النقطة.
 */
export function BackupActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);

  async function post(action: "run" | "verify"): Promise<BackupResponse> {
    const response = await fetch("/api/owner/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = (await response.json().catch(() => null)) as BackupResponse | null;
    if (!response.ok) throw new Error(body?.error ?? "الإجراء فشل.");
    return body ?? {};
  }

  async function runLoop(action: "run" | "verify") {
    if (action === "run") {
      const ok = window.confirm(
        "بدء/استئناف نسخة احتياطية شاملة دلوقتي (كل جداول قاعدة البيانات بما فيها بنك الأسئلة)؟ هتتقرأ على دفعات صغيرة بهدوء وتتحفظ مضغوطة في مخزن خاص، وتقدر توقفها في أي وقت وتستأنف بعدين. مفيش بيانات هتتعدل."
      );
      if (!ok) return;
    }
    stopRef.current = false;
    setBusy(action);
    setError(null);
    setMessage(null);
    try {
      for (;;) {
        const body = await post(action);
        if (action === "run") {
          setMessage(
            body.complete
              ? `اكتملت النسخة ${body.runId ?? ""}: ${formatNumber(body.rows ?? 0)} صف من ${formatNumber(body.tablesDone ?? 0)}/${formatNumber(body.tables ?? 0)} جدول في ${formatNumber(body.parts ?? 0)} جزء (${formatNumber(Math.round((body.bytes ?? 0) / 1024))} كيلوبايت مضغوطة). شغّل التحقق عشان تثبت سلامتها.`
              : `جارٍ النسخ… اتحفظ ${formatNumber(body.rows ?? 0)} صف، جداول خلصت ${formatNumber(body.tablesDone ?? 0)}/${formatNumber(body.tables ?? 0)}${body.currentTable ? `، الجدول الحالي ${body.currentTable}` : ""}.`
          );
          if (body.complete) break;
          if (body.status === "failed") {
            throw new Error(
              `النسخة خلصت بجداول فاشلة (${formatNumber(body.tablesFailed ?? 0)}). شوف حالة كل جدول تحت.`
            );
          }
          if (body.error) {
            setMessage(
              `وقفت النسخة مؤقتًا عند ${body.currentTable ?? "جدول"} (${body.error}). التقدم محفوظ — استأنف لما القاعدة تهدى.`
            );
            break;
          }
          if (body.status === "busy") {
            setMessage("فيه تقدّم نسخة شغال أصلًا (كرون أو نافذة تانية). استنى دقيقة وحدّث الصفحة.");
            break;
          }
        } else {
          setMessage(
            body.complete
              ? `التحقق ناجح: ${formatNumber(body.checkedParts ?? 0)} جزء و${formatNumber(body.checkedRows ?? 0)} صف، البصمات والأعداد مطابقة للـmanifest.`
              : `جارٍ التحقق… اتفحص ${formatNumber(body.checkedParts ?? 0)}/${formatNumber(body.totalParts ?? 0)} جزء (${formatNumber(body.checkedRows ?? 0)} صف).`
          );
          if (body.complete) break;
          if (body.status === "failed") {
            throw new Error(body.error ?? "التحقق فشل — النسخة دي مش موثوقة.");
          }
        }
        if (stopRef.current) {
          setMessage("وقفتها يدويًا. التقدم محفوظ وتقدر تستأنف من نفس الزرار.");
          break;
        }
        router.refresh();
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => runLoop("run")} disabled={busy !== null}>
          {busy === "run" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
          بدء / استئناف نسخة شاملة
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => runLoop("verify")} disabled={busy !== null}>
          {busy === "verify" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
          التحقق من آخر نسخة مكتملة
        </button>
        {busy !== null ? (
          <button type="button" className="btn btn-ghost" onClick={() => { stopRef.current = true; }}>
            <OctagonPause size={16} aria-hidden="true" />
            إيقاف بعد الدفعة الحالية
          </button>
        ) : null}
      </div>
      {message ? <div className="alert alert-success" role="status">{message}</div> : null}
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    </div>
  );
}
