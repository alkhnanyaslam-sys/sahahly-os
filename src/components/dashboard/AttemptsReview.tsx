"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";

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
      <p className="card flex items-center gap-2 p-5 text-sm text-slate-600">
        <Loader2 size={16} className="animate-spin" /> بنقرأ التسليمات…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{rows.length} تسليم</p>
        <button type="button" onClick={() => void load()} className="btn-ghost px-3 py-1.5 text-xs">
          <RefreshCw size={14} /> حدّث
        </button>
      </div>

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>
      ) : null}

      {rows.length === 0 ? (
        <p className="card p-5 text-sm text-slate-600">لسه محدش سلّم.</p>
      ) : null}

      {rows.map((attempt) => {
        const edit = draft[attempt.id] ?? {
          score: String(attempt.score),
          note: attempt.teacher_note ?? "",
        };
        return (
          <section key={attempt.id} className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">{attempt.student_name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {new Date(attempt.submitted_at).toLocaleString("ar-EG")} ·{" "}
                  {attempt.status === "approved" ? "الدرجة معتمدة" : "مستني المراجعة"}
                </p>
              </div>
              <span className="badge-sky text-xs">
                {attempt.score} / {attempt.max_score}
              </span>
            </div>

            {needsJustify && attempt.justify_text ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-bold text-amber-900">تعليل الطالب — تصحيح يدوي</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-amber-950">
                  {attempt.justify_text}
                </p>
              </div>
            ) : null}

            <ol className="mt-3 space-y-2">
              {attempt.detail.map((row) => (
                <li key={row.question_id} className="rounded-lg border border-slate-200 p-3 text-sm">
                  <p className="font-semibold text-slate-800">
                    {row.position}. {row.prompt}
                  </p>
                  <p className="mt-1 text-slate-600">
                    اختار: {row.chosen === null ? "ماسابش إجابة" : row.options[row.chosen] ?? "—"}
                  </p>
                  <p className={row.correct ? "text-emerald-700" : "text-rose-700"}>
                    الصح: {row.options[row.correct_index] ?? "—"} {row.correct ? "✓" : "✗"}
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
                  className="input w-24"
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
                className="btn-success px-4 py-2 text-sm"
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
