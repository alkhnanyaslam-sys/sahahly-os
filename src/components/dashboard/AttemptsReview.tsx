"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useCallback, useEffect, useState } from "react";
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
      <div className="nz-tcard space-y-3 p-5" aria-busy="true">
        <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-5 w-40" />
        <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-11 w-full" />
        <span className="sr-only">بنقرأ التسليمات…</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold tabular-nums text-[light-dark(#334155,#c3d2ea)]">{toArabicDigits(rows.length)} تسليم</p>
        <button type="button" onClick={() => void load()} className="nz-ghost-btn px-3 py-1.5 text-xs">
          <DemoIcon name="refresh" size={14} /> حدّث
        </button>
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">{error}</p>
      ) : null}

      {rows.length === 0 ? (
        <section className="nz-tcard"><EmptyState icon="clipboard" tone="teal" title="لسه محدش سلّم" body="أول تسليم يوصل هيظهر هنا بدرجته وتفاصيل إجاباته." /></section>
      ) : null}

      {rows.map((attempt) => {
        const edit = draft[attempt.id] ?? {
          score: String(attempt.score),
          note: attempt.teacher_note ?? "",
        };
        return (
          <section key={attempt.id} className="nz-tcard p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <AvatarInitials name={attempt.student_name} tone="teal" />
                <div>
                <p className="text-sm font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{attempt.student_name}</p>
                <p className="mt-1 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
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
              <div className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] mt-3 flex-col">
                <p className="text-xs font-bold text-warning-700">تعليل الطالب — تصحيح يدوي</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-warning-700">
                  {attempt.justify_text}
                </p>
              </div>
            ) : null}

            <ol className="mt-3 space-y-2">
              {attempt.detail.map((row) => (
                <li key={row.question_id} className={`rounded-[16px] border p-3.5 text-sm ${row.correct ? "border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)]" : "border-[#ef5d7a]/40 bg-[light-dark(#fdeef1,#3a1622)]/50"}`}>
                  <p className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                    {row.position}. {row.prompt}
                  </p>
                  <p className="mt-1 text-[light-dark(#334155,#c3d2ea)]">
                    اختار: {row.chosen === null ? "ماسابش إجابة" : row.options[row.chosen] ?? "—"}
                  </p>
                  <p className={`mt-1 flex items-center gap-1.5 font-bold ${row.correct ? "text-[light-dark(#14663a,#7fe3ae)]" : "text-[light-dark(#b02a45,#ff9db2)]"}`}>
                    {row.correct ? <DemoIcon name="check" size={15} aria-hidden="true" /> : <DemoIcon name="x" size={15} aria-hidden="true" />}
                    الصح: {row.options[row.correct_index] ?? "—"}
                  </p>
                </li>
              ))}
            </ol>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] text-xs" htmlFor={`score-${attempt.id}`}>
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
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-24 tabular-nums"
                />
              </div>
              <div className="min-w-[220px] flex-1">
                <label className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] text-xs" htmlFor={`note-${attempt.id}`}>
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
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
                />
              </div>
              <button
                type="button"
                onClick={() => void save(attempt, true)}
                disabled={busyId === attempt.id}
                className="nz-btn nz-teal nz-sm px-4 py-2 text-sm"
              >
                {busyId === attempt.id ? (
                  <DemoIcon name="loader" size={15} className="animate-spin" />
                ) : (
                  <DemoIcon name="checkCircle" size={15} />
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
