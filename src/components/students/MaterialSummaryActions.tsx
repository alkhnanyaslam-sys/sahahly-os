"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpenCheck, Loader2, Printer, Sparkles } from "lucide-react";
import { friendlyClientError } from "@/lib/ai-errors";

export default function MaterialSummaryActions({
  materialId,
  hasSummary,
  subject,
}: {
  materialId: string;
  hasSummary: boolean;
  subject?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [quizBusy, setQuizBusy] = useState(false);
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
        setError(friendlyClientError(json?.reason ?? json?.error, "مقدرناش نعمل الملخص. جرّب تاني."));
        return;
      }
      router.refresh();
    } catch {
      setError("مفيش اتصال.");
    } finally {
      setBusy(false);
    }
  }

  async function quizFromMaterial() {
    setQuizBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: (subject || "مادة الملف").slice(0, 100),
          difficulty: "medium",
          num_questions: 5,
          time_limit_minutes: 10,
          material_id: materialId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(friendlyClientError(json?.reason ?? json?.error, "مقدرناش نجهّز الأسئلة. جرّب تاني."));
        return;
      }
      router.push(`/student/quiz/${json.session_id}`);
    } catch {
      setError("مفيش اتصال.");
    } finally {
      setQuizBusy(false);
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
        <button
          type="button"
          onClick={() => void quizFromMaterial()}
          disabled={quizBusy}
          className="btn-secondary px-5 py-2.5"
        >
          {quizBusy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <BookOpenCheck size={16} aria-hidden="true" />}
          اختبر نفسي على الملف ده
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
