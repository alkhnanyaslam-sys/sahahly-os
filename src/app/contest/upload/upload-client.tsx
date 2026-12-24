"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface UploadResult {
  name: string;
  status: "queued" | "uploading" | "checking" | "done" | "duplicate" | "error";
  message?: string;
}

const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

function putToSignedUrl(url: string, file: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url, true);
    request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`upload_${request.status}`)));
    request.onerror = () => reject(new Error("upload_network"));
    request.onabort = () => reject(new Error("upload_aborted"));
    request.send(file);
  });
}

export default function UploadClient({ verified }: { verified: boolean }) {
  const router = useRouter();
  const [results, setResults] = useState<UploadResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  function setResult(index: number, patch: Partial<UploadResult>) {
    setResults((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function uploadOne(file: File, index: number) {
    if (!ACCEPTED.includes(file.type)) {
      setResult(index, { status: "error", message: "النوع مش مسموح." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setResult(index, { status: "error", message: "الملف أكبر من 25 ميجابايت." });
      return;
    }

    try {
      const intentResponse = await fetch("/api/contest/upload/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_name: file.name, mime_type: file.type, file_size: file.size }),
      });
      const intent = (await intentResponse.json()) as {
        upload_id?: string;
        signed_url?: string;
        error?: string;
      };
      if (!intentResponse.ok || !intent.upload_id || !intent.signed_url) {
        setResult(index, { status: "error", message: intent.error ?? "مقدرناش نجهّز الرفع." });
        return;
      }

      setResult(index, { status: "uploading" });
      await putToSignedUrl(intent.signed_url, file, setProgress);

      setResult(index, { status: "checking" });
      const completeResponse = await fetch("/api/contest/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ upload_id: intent.upload_id }),
      });
      const complete = (await completeResponse.json()) as {
        duplicate?: boolean;
        message?: string;
        error?: string;
      };
      if (!completeResponse.ok) {
        setResult(index, { status: "error", message: complete.error ?? "الفحص فشل." });
        return;
      }
      setResult(index, {
        status: complete.duplicate ? "duplicate" : "done",
        message: complete.message,
      });
    } catch {
      setResult(index, { status: "error", message: "الرفع قطع. جرّب تاني." });
    }
  }

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const files = Array.from(list).slice(0, 10);
    setBusy(true);
    setResults(files.map((file) => ({ name: file.name, status: "queued" })));
    for (let index = 0; index < files.length; index += 1) {
      setProgress(0);
      await uploadOne(files[index] as File, index);
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <label
        className={`block rounded-panel border border-dashed p-8 text-center transition-colors ${
          verified
            ? "cursor-pointer border-line-strong bg-surface hover:border-blue-300 dark:border-blue-800 hover:bg-brand-soft dark:hover:bg-blue-950"
            : "cursor-not-allowed border-line bg-surface-muted opacity-70"
        }`}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.webp"
          disabled={!verified || busy}
          onChange={(event) => void handleFiles(event.target.files)}
          className="hidden"
        />
        <span className="block text-sm font-extrabold text-ink">
          {busy ? "بنرفع…" : "اختار الملفات أو اسحبها هنا"}
        </span>
        <span className="mt-1 block text-xs text-ink-muted">PDF أو JPG أو PNG أو WebP · حتى 25 ميجابايت للملف</span>
      </label>

      {busy ? (
        <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      ) : null}

      {results.length > 0 ? (
        <ul className="border-t border-line">
          {results.map((row, index) => (
            <li key={`${row.name}-${index}`} className="flex min-h-11 flex-wrap items-center gap-2 border-b border-line px-1 py-3 text-sm">
              <span className="truncate font-semibold">{row.name}</span>
              <span className="ms-auto text-xs font-bold text-ink-soft">
                {row.status === "queued"
                  ? "في الانتظار"
                  : row.status === "uploading"
                    ? `بيرفع ${progress}%`
                    : row.status === "checking"
                      ? "بنفحصه"
                      : row.status === "done"
                        ? "اتسجل · مستني مراجعة"
                        : row.status === "duplicate"
                          ? "مكرر"
                          : "فشل"}
              </span>
              {row.message ? <span className="w-full text-xs text-ink-muted">{row.message}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
