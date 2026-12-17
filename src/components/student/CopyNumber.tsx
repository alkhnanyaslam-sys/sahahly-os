"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopyNumber({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      data-copyable="true"
      className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-base font-bold text-ink"
      aria-label={`انسخ رقم التحويل ${value}`}
    >
      <span dir="ltr" className="font-latin tracking-wide">{value}</span>
      {copied ? (
        <Check size={16} aria-hidden="true" className="text-success-700" />
      ) : (
        <Copy size={16} aria-hidden="true" className="text-ink-muted" />
      )}
      <span className="text-xs font-semibold text-ink-soft">{copied ? "تم النسخ" : "انسخ"}</span>
    </button>
  );
}
