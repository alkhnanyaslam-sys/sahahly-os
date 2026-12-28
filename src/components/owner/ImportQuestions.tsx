"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { formatNumber } from "@/lib/utils";

type RawRow = Record<string, unknown>;

interface ImportSummary {
  total: number;
  valid: number;
  inserted: number;
  duplicates: number;
  invalid: number;
}

interface ImportResult {
  index: number;
  status: "inserted" | "duplicate" | "invalid";
  errors?: string[];
}

/**
 * استيراد أسئلة CSV/JSON بمعاينة وتحقق قبل الحفظ.
 * الأعمدة المتوقعة: subject, topic, question, options (مفصولة بـ |) أو
 * option_a..option_d, correct_index, explanation, source_book, format, language.
 * الحفظ دائمًا held للمراجعة — لا نشر من الاستيراد.
 */
export function ImportQuestions() {
  const router = useRouter();
  const [rows, setRows] = useState<RawRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [problems, setProblems] = useState<ImportResult[]>([]);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function onFile(file: File) {
    setMessage(null);
    setSummary(null);
    setProblems([]);
    setFileName(file.name);
    try {
      // سقف قبل القراءة: ملف ضخم كان بيتحمّل كله في ذاكرة التبويب.
      if (file.size > 5 * 1024 * 1024) throw new Error("حجم الملف أكبر من 5 ميجابايت.");
      const text = await file.text();
      let parsed: RawRow[] = [];
      if (file.name.toLowerCase().endsWith(".json")) {
        const data = JSON.parse(text) as unknown;
        if (!Array.isArray(data)) throw new Error("ملف JSON لازم يكون قائمة أسئلة.");
        parsed = data.filter(
          (item): item is RawRow => Boolean(item) && typeof item === "object"
        );
      } else {
        const result = Papa.parse<RawRow>(text, { header: true, skipEmptyLines: true });
        parsed = result.data.filter((row) => Object.values(row).some((value) => String(value ?? "").trim()));
      }
      if (parsed.length === 0) throw new Error("الملف فاضي أو أعمدته غير معروفة.");
      if (parsed.length > 500)
        throw new Error("الاستيراد بحد أقصى 500 سؤال في المرة — قسّم الملف.");
      setRows(parsed);
    } catch (error) {
      setRows([]);
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "تعذّرت قراءة الملف.",
      });
    }
  }

  async function submit(dryRun: boolean) {
    if (rows.length === 0) return;
    if (
      !dryRun &&
      !window.confirm(
        `حفظ ${formatNumber(rows.length)} سؤال محجوزة للمراجعة (held)؟ لن يظهر أي منها للطالب قبل إلغاء الحجز يدويًا.`
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/questions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, dryRun }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        summary?: ImportSummary;
        results?: ImportResult[];
      };
      if (!response.ok && !payload.summary)
        throw new Error(payload.error || "تعذّر الاستيراد.");
      if (payload.summary) setSummary(payload.summary);
      setProblems((payload.results ?? []).filter((result) => result.status !== "inserted"));
      setMessage({
        kind: response.ok ? "success" : "error",
        text: dryRun
          ? "اكتمل فحص المعاينة من غير حفظ — راجع الأعداد والمشكلات تحت."
          : payload.error ||
            `تم الاستيراد: أُدخل ${formatNumber(payload.summary?.inserted ?? 0)} سؤال محجوز للمراجعة.`,
      });
      if (!dryRun && response.ok) {
        setRows([]);
        setFileName("");
        router.refresh();
      }
    } catch (error) {
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "تعذّر الاستيراد.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="nz-x-card">
      <summary className="cursor-pointer font-extrabold nz-x-ink">
        استيراد أسئلة CSV / JSON
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm leading-6 nz-x-muted">
          الأعمدة: <span dir="ltr">subject, topic, question, options, correct_index, explanation, source_book, format, language</span>{" "}
          — الاختيارات مفصولة بـ | أو أعمدة option_a إلى option_d. كل المستورد يدخل محجوزًا
          للمراجعة (held)، والمكرر بنفس النص يُرفض.
        </p>
        <label className="nz-x-ghost cursor-pointer">
          <DemoIcon name="bot" size={16} />
          اختيار ملف
          <input
            type="file"
            accept=".csv,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
            }}
          />
        </label>
        {rows.length > 0 ? (
          <>
            <p className="text-sm font-bold nz-x-ink">
              {fileName}: {formatNumber(rows.length)} صف — معاينة أول {formatNumber(Math.min(5, rows.length))}
            </p>
            <div className="overflow-x-auto">
              <table className="nz-x-table min-w-[700px]">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>المادة</th>
                    <th>الموضوع</th>
                    <th>السؤال</th>
                    <th>الصحيح</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      <td>{formatNumber(index + 1)}</td>
                      <td>{String(row.subject ?? "—")}</td>
                      <td>{String(row.topic ?? "—")}</td>
                      <td className="max-w-md">{String(row.question ?? "—").slice(0, 140)}</td>
                      <td>{String(row.correct_index ?? row.correctIndex ?? "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="nz-x-ghost"
                disabled={busy}
                onClick={() => submit(true)}
              >
                {busy ? <DemoIcon name="refresh" size={16} className="animate-spin" /> : null}
                فحص قبل الحفظ
              </button>
              <button
                type="button"
                className="nz-x-btn sm"
                disabled={busy}
                onClick={() => submit(false)}
              >
                حفظ محجوزًا للمراجعة
              </button>
            </div>
          </>
        ) : null}
        {summary ? (
          <p className="text-sm font-bold nz-x-ink">
            الإجمالي {formatNumber(summary.total)} · صالح {formatNumber(summary.valid)} · أُدخل{" "}
            {formatNumber(summary.inserted)} · مكرر {formatNumber(summary.duplicates)} · غير صالح{" "}
            {formatNumber(summary.invalid)}
          </p>
        ) : null}
        {problems.length > 0 ? (
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm nz-x-rose">
            {problems.slice(0, 50).map((problem) => (
              <li key={problem.index}>
                صف {formatNumber(problem.index + 1)}: {(problem.errors ?? []).join("؛ ")}
              </li>
            ))}
          </ul>
        ) : null}
        {message ? (
          <p role="alert" className={message.kind === "success" ? "nz-x-alert success" : "nz-x-alert error"}>
            {message.text}
          </p>
        ) : null}
      </div>
    </details>
  );
}
