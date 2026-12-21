"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Upload } from "lucide-react";
import { friendlyClientError } from "@/lib/ai-errors";
import { PDF_PAGE_CAP, countPdfPages, pdfPageCapMessage } from "@/lib/pdf-pages";

export default function MaterialUpload({ pageCap = PDF_PAGE_CAP, planLabel }: { pageCap?: number; planLabel?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function upload(file: File) {
    // الصورة بتتقرا كصفحة واحدة، والـPDF بيتقاس عدد صفحاته.
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      // رفع على مرحلتين: السيرفر بيفتح رابطًا موقّعًا، والمتصفح بيرفع الملف
      // على التخزين مباشرة، وبعدين السيرفر بيقرا الكائن ويتحقق منه. الملف
      // مابيعديش من دالة السيرفر، فحد 4.5 ميجابايت بتاع Vercel مالوش علاقة
      // بحجمه - قبل كده كل ملف أكبر من 4.5 كان بيترفض قبل ما الكود يشتغل.
      const ticketRes = await fetch("/api/student/material/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ size: file.size, kind: isPdf ? "pdf" : "image" }),
      });
      const ticket = await ticketRes.json().catch(() => ({}));
      if (!ticketRes.ok || !ticket?.signedUrl || !ticket?.path) {
        setError(friendlyClientError(ticket?.error, "مقدرناش نجهّز الرفع. جرّب تاني."));
        return;
      }

      const putRes = await fetch(ticket.signedUrl as string, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" },
        body: file,
      });
      if (!putRes.ok) {
        setError("مقدرناش نرفع الملف للتخزين. جرّب تاني.");
        return;
      }

      const res = await fetch("/api/student/material/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: ticket.path, name: file.name }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(friendlyClientError(json?.reason ?? json?.error, "مقدرناش نرفع الملف. جرّب تاني."));
        return;
      }
      setOk(
        isPdf
          ? `تم رفع ${file.name} — ${json.pages ?? 0} صفحة، ${json.characters ?? 0} حرف مقروء.`
          : `تم قراءة الصورة ${file.name} — ${json.characters ?? 0} حرف مقروء.`,
      );
      router.refresh();
    } catch {
      setError("مفيش اتصال.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label className="btn-student w-full cursor-pointer py-3">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
        {busy ? "بيتقرا..." : "اختار ملف PDF أو صورة من الكتاب"}
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void (async () => {
              // فحص عدد الصفحات في المتصفح قبل أي رفع (للـPDF بس؛ الصورة صفحة واحدة).
              const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
              if (isPdf) {
                const pages = await countPdfPages(file);
                if (pages !== null && pages > pageCap) {
                  setOk(null);
                  setError(pdfPageCapMessage(pages, pageCap, planLabel));
                  return;
                }
              }
              await upload(file);
            })();
          }}
        />
      </label>

      {ok ? <p className="mt-2 text-xs font-semibold text-sky-800">{ok}</p> : null}
      {error ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-danger-50 px-3 py-2 text-xs leading-6 text-danger-700">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
