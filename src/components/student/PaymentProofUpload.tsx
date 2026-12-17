"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Upload } from "lucide-react";

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function PaymentProofUpload({
  paymentId,
  alreadySent,
}: {
  paymentId: string;
  alreadySent: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function upload() {
    if (!file) {
      setError("اختار صورة التحويل الأول.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("payment_id", paymentId);
      form.append("file", file);
      const response = await fetch("/api/student/payments/proof", {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        setError(await readError(response, "مقدرناش نرفع الإثبات. جرّب تاني."));
        return;
      }
      setDone(true);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <label htmlFor={`proof-${paymentId}`} className="block text-xs font-semibold text-ink-soft">
        {alreadySent ? "ارفع إثبات تاني (اختياري)" : "ارفع صورة التحويل"}
      </label>
      <input
        ref={inputRef}
        id={`proof-${paymentId}`}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label
          htmlFor={`proof-${paymentId}`}
          className="btn-secondary cursor-pointer px-3 py-2 text-xs"
        >
          <Paperclip size={14} aria-hidden="true" />
          اختار ملف
        </label>
        <span className="text-xs text-ink-muted">
          {file ? file.name : "مفيش ملف مختار — صورة أو PDF"}
        </span>
      </div>
      <button
        type="button"
        onClick={upload}
        disabled={busy || !file}
        className="btn-primary mt-3 w-full py-2.5"
      >
        <Upload size={15} aria-hidden="true" />
        {busy ? "بيترفع…" : "ابعت الإثبات"}
      </button>
      {error ? <p className="mt-2 text-xs text-danger-700">{error}</p> : null}
      {done ? <p className="mt-2 text-xs text-success-700">تم رفع الإثبات، مستني مراجعة المدرس.</p> : null}
    </div>
  );
}
