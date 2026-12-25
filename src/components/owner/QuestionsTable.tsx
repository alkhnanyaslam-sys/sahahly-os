"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ANSWER_STATUS_LABELS,
  FORMAT_LABELS,
  LANGUAGE_LABELS,
  PUBLISHABLE_STATUSES,
} from "@/lib/owner-question-shared";
import { formatDateAr, formatNumber } from "@/lib/utils";
import { Tone } from "@/components/owner/ui";

export interface QuestionListRow {
  id: string;
  subject: string | null;
  topic: string | null;
  format: string | null;
  language: string | null;
  question: string | null;
  correct_index: number | null;
  source_book: string | null;
  answer_status: string | null;
  hold_reason: string | null;
  needs_figure: boolean | null;
  has_figure: boolean | null;
  created_at: string | null;
}

function statusTone(status: string | null): "success" | "warning" | "danger" | "quiet" | "brand" {
  if (status === "held") return "warning";
  if (status === "missing") return "danger";
  if (status === "official") return "success";
  if (status === "derived") return "brand";
  return "quiet";
}

export function QuestionsTable({ rows }: { rows: QuestionListRow[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [targetStatus, setTargetStatus] = useState<string>("derived");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(action: "hold" | "unhold") {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (action === "hold" && !reason.trim()) {
      setMessage({ kind: "error", text: "اكتب سبب الحجز أولًا — الحجز بلا سبب مرفوض." });
      return;
    }
    const confirmText =
      action === "hold"
        ? `حجز ${formatNumber(ids.length)} سؤال بسبب: «${reason.trim()}»؟ الأسئلة المحجوزة تخرج من خدمة الطالب والمدرس فورًا، ولا تُحذف.`
        : `إلغاء حجز ${formatNumber(ids.length)} سؤال ونشرها بحالة «${ANSWER_STATUS_LABELS[targetStatus]}»؟ لن يُنشر إلا المكتمل من مصدر موثّق مسموح، والباقي سيُتخطى مع ذكر السبب.`;
    if (!window.confirm(confirmText)) return;

    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/questions/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action, reason: reason.trim(), targetStatus }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        affected?: number;
        skipped?: { id: string; reason: string }[];
      };
      if (!response.ok) throw new Error(payload.error || "تعذّر تنفيذ الإجراء.");
      const skipped = payload.skipped ?? [];
      const skippedText =
        skipped.length > 0
          ? ` تُخطّي ${formatNumber(skipped.length)}: ${skipped
              .slice(0, 3)
              .map((item) => item.reason)
              .join("؛ ")}${skipped.length > 3 ? "…" : ""}`
          : "";
      setMessage({
        kind: "success",
        text: `تم: تأثر ${formatNumber(payload.affected ?? 0)} سؤال.${skippedText}`,
      });
      setSelected(new Set());
      router.refresh();
    } catch (error) {
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "تعذّر تنفيذ الإجراء.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <p className="text-sm font-bold text-ink">
          المحدد: {formatNumber(selected.size)} سؤال
        </p>
        <label className="block min-w-52 flex-1">
          <span className="label">سبب الحجز (إلزامي للحجز)</span>
          <input
            className="input"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="مثال: شك في مفتاح الإجابة بانتظار التحقق"
          />
        </label>
        <button
          type="button"
          className="nz-x-btn sm"
          disabled={busy || selected.size === 0}
          onClick={() => runBulk("hold")}
        >
          {busy ? <DemoIcon name="refresh" size={16} className="animate-spin" /> : <DemoIcon name="x" size={16} />}
          حجز المحدد
        </button>
        <label className="block">
          <span className="label">حالة النشر عند إلغاء الحجز</span>
          <select
            className="input"
            value={targetStatus}
            onChange={(event) => setTargetStatus(event.target.value)}
          >
            {PUBLISHABLE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {ANSWER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-success"
          disabled={busy || selected.size === 0}
          onClick={() => runBulk("unhold")}
        >
          <DemoIcon name="check" size={16} />
          إلغاء حجز المحدد
        </button>
      </div>

      {message ? (
        <p role="alert" className={message.kind === "success" ? "alert-success" : "alert-error"}>
          {message.text}
        </p>
      ) : null}

      <div className="card overflow-x-auto">
        <table className="table-clean min-w-[900px]">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="تحديد كل أسئلة الصفحة"
                  checked={allSelected}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked ? new Set(rows.map((row) => row.id)) : new Set()
                    )
                  }
                />
              </th>
              <th>السؤال</th>
              <th>المادة / الموضوع</th>
              <th>النوع / اللغة</th>
              <th>المصدر</th>
              <th>الحالة</th>
              <th>صورة</th>
              <th>أُضيف</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label="تحديد السؤال"
                    checked={selected.has(row.id)}
                    onChange={() => toggle(row.id)}
                  />
                </td>
                <td className="max-w-md">
                  <Link
                    href={`/owner/questions/${row.id}`}
                    className="font-semibold text-ink hover:text-brand-deep dark:hover:text-blue-300"
                  >
                    {(row.question ?? "—").slice(0, 160)}
                    {(row.question ?? "").length > 160 ? "…" : ""}
                  </Link>
                  {row.answer_status === "held" && row.hold_reason ? (
                    <p className="mt-1 text-xs text-warning-700">سبب الحجز: {row.hold_reason}</p>
                  ) : null}
                </td>
                <td>
                  <p className="font-semibold text-ink">{row.subject ?? "—"}</p>
                  <p className="text-xs text-ink-muted">{row.topic ?? "غير مصنّف"}</p>
                </td>
                <td>
                  {FORMAT_LABELS[row.format ?? ""] ?? row.format ?? "—"}
                  <span className="text-ink-muted">
                    {" · "}
                    {LANGUAGE_LABELS[row.language ?? ""] ?? row.language ?? "—"}
                  </span>
                </td>
                <td className="max-w-44">{row.source_book ?? "بلا مصدر"}</td>
                <td>
                  <Tone tone={statusTone(row.answer_status)}>
                    {ANSWER_STATUS_LABELS[row.answer_status ?? ""] ?? row.answer_status ?? "—"}
                  </Tone>
                </td>
                <td>
                  {row.needs_figure ? (
                    row.has_figure ? (
                      <Tone tone="success">مرفقة</Tone>
                    ) : (
                      <Tone tone="danger">مطلوبة وغائبة</Tone>
                    )
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap text-xs">
                  {row.created_at ? formatDateAr(row.created_at) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
