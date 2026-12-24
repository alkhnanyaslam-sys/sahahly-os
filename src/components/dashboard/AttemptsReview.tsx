"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, ClipboardCheck, Loader2, RefreshCw, X } from "lucide-react";
import { AvatarInitials, EmptyState, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

interface DetailRow {
  question_id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number;
  chosen: number | null;
  correct: boolean;
  points: number;
}

interface AttemptRow {
  id: string;
  student_name: string;
  score: number;
  max_score: number;
  status: string;
  teacher_note: string | null;
  submitted_at: string;
  justify_text: string | null;
  detail: DetailRow[];
}

export default function AttemptsReview({ assessmentId }: { assessmentId: string }) {
  const [rows, setRows] = useState<AttemptRow[]>([]);
  const [needsJustify, setNeedsJustify] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, { score: string; note: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/attempts`);
      const data = (await response.json().catch(() => ({}))) as {
        attempts?: AttemptRow[];
        assessment?: { answer_mode?: string };
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "مقدرناش نقرأ التسليمات.");
        return;
      }
      setRows(data.attempts ?? []);
      setNeedsJustify(data.assessment?.answer_mode === "mcq_essay");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(attempt: AttemptRow, approve: boolean) {
    const edit = draft[attempt.id];
    const score = edit?.score ? Number(edit.score) : attempt.score;
    if (Number.isNaN(score) || score < 0) {
      setError("الدرجة لازم تكون رقم موجب.");
      return;
    }
    setBusyId(attempt.id);
    setError(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/attempts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attempt_id: attempt.id,
          score,
          teacher_note: edit?.note ?? attempt.teacher_note ?? undefined,
          approve,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "مقدرناش نحفظ.");
        return;
      }
      await load();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="card space-y-3 p-5" aria-busy="true">
        <div className="skeleton h-5 w-40" />
        <div className="skeleton h-11 w-full" />
        <span className="sr-only">بنقرأ التسليمات…</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold tabular-nums text-ink-soft">{toArabicDigits(rows.length)} تسليم</p>
        <button type="button" onClick={() => void load()} className="btn-secondary px-3 py-1.5 text-xs">
          <RefreshCw size={14} /> حدّث
        </button>
      </div>

      {error ? (
        <p role="alert" className="alert-error">{error}</p>
      ) : null}

      {rows.length === 0 ? (
        <section className="card"><EmptyState icon={ClipboardCheck} tone="teal" title="لسه محدش سلّم" body="أول تسليم يوصل هيظهر هنا بدرجته وتفاصيل إجاباته." /></section>
      ) : null}

      {rows.map((attempt) => {
        const edit = draft[attempt.id] ?? {
          score: String(attempt.score),
          note: attempt.teacher_note ?? "",
        };
        return (
          <section key={attempt.id} className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <AvatarInitials name={attempt.student_name} tone="teal" />
                <div>
                <p className="text-sm font-extrabold text-ink">{attempt.student_name}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {new Date(attempt.submitted_at).toLocaleString("ar-EG")} ·{" "}
                  {attempt.status === "approved" ? "الدرجة معتمدة" : "مستني المراجعة"}
                </p>
                </div>
              </div>
              <span className="flex items-center gap-2">
                <StatusPill tone={attempt.status === "approved" ? "success" : "amber"}>
                  {attempt.status === "approved" ? "معتمدة" : "مستني المراجعة"}
                </StatusPill>
                <StatusPill tone="blue" dot={false}>
                  {attempt.score} / {attempt.max_score}
                </StatusPill>
              </span>
            </div>

            {needsJustify && attempt.justify_text ? (
              <div className="alert-warning mt-3 flex-col">
                <p className="text-xs font-bold text-warning-700">تعليل الطالب — تصحيح يدوي</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-warning-700">
                  {attempt.justify_text}
                </p>
              </div>
            ) : null}

            <ol className="mt-3 space-y-2">
              {attempt.detail.map((row) => (
                <li key={row.question_id} className={`rounded-card border p-3.5 text-sm ${row.correct ? "border-line bg-surface" : "border-[var(--error)]/40 bg-[var(--error-soft)]/50"}`}>
                  <p className="font-semibold text-ink">
                    {row.position}. {row.prompt}
                  </p>
                  <p className="mt-1 text-ink-soft">
                    اختار: {row.chosen === null ? "ماسابش إجابة" : row.options[row.chosen] ?? "—"}
                  </p>
                  <p className={`mt-1 flex items-center gap-1.5 font-bold ${row.correct ? "text-[var(--success)]" : "text-[var(--error)]"}`}>
                    {row.correct ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
                    الصح: {row.options[row.correct_index] ?? "—"}
                  </p>
                </li>
              ))}
            </ol>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div>
                <label className="label text-xs" htmlFor={`score-${attempt.id}`}>
                  الدرجة
                </label>
                <input
                  id={`score-${attempt.id}`}
                  type="number"
                  min={0}
                  max={attempt.max_score}
                  value={edit.score}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [attempt.id]: { ...edit, score: event.target.value },
                    }))
                  }
                  className="input w-24 tabular-nums"
                />
              </div>
              <div className="min-w-[220px] flex-1">
                <label className="label text-xs" htmlFor={`note-${attempt.id}`}>
                  ملاحظة للطالب (اختياري)
                </label>
                <input
                  id={`note-${attempt.id}`}
                  type="text"
                  value={edit.note}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [attempt.id]: { ...edit, note: event.target.value },
                    }))
                  }
                  className="input w-full"
                />
              </div>
              <button
                type="button"
                onClick={() => void save(attempt, true)}
                disabled={busyId === attempt.id}
                className="btn-teal px-4 py-2 text-sm"
              >
                {busyId === attempt.id ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                اعتمد الدرجة
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
