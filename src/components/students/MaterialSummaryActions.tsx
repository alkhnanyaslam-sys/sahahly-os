"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Printer, Sparkles } from "lucide-react";

export default function MaterialSummaryActions({
  materialId,
  hasSummary,
}: {
  materialId: string;
  hasSummary: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/student/material/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material_id: materialId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.reason ?? json?.error ?? "تعذر عمل الملخص.");
        return;
      }
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="no-print mt-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void generate()}
          disabled={busy}
          className="btn-student px-5 py-2.5"
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
          {hasSummary ? "اعمل ملخص جديد" : "اعمل الملخص"}
        </button>
        {hasSummary ? (
          <button type="button" onClick={() => window.print()} className="btn-secondary px-5 py-2.5">
            <Printer size={16} aria-hidden="true" />
            اطبع أو احفظ PDF
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
