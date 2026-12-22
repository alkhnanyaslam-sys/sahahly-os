"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";

/**
 * تنزيل ملف من API مالك عبر fetch (حتى يصل Origin ويمر فحص نفس الأصل)
 * بدل رابط تنقّل مباشر لا يحمل Origin.
 */
export async function downloadFromApi(url: string, fallbackName: string): Promise<void> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "مقدرناش نجهّز الملف. جرّب تاني.");
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = match?.[1] ?? fallbackName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export function ExportButton({
  url,
  label = "تصدير CSV",
  fallbackName = "export.csv",
}: {
  url: string;
  label?: string;
  fallbackName?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await downloadFromApi(url, fallbackName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className="btn btn-secondary" onClick={run} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
        {label}
      </button>
      {error ? <span role="alert" className="text-xs font-bold text-danger-700">{error}</span> : null}
    </span>
  );
}
