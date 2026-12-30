"use client";

import "@/components/magic/magic.css";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { useCallback, useEffect, useState } from "react";
import { AvatarInitials, EmptyState, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

interface DetailRow {
  question_id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number | null;
  chosen: number | null;
  correct: boolean;
  points: number;
  question_type?: "mcq" | "essay";
  essay_answer?: string | null;
  essay_score?: number | null;
  model_answer?: string | null;
  explanation?: string | null;
}

interface AttemptRow {
  id: string;
  student_name: string;
  student_code?: string | null;
  score: number;
  max_score: number;
  status: string;
  teacher_note: string | null;
  submitted_at: string;
  justify_text: string | null;
  mcq_score?: number | null;
  detail: DetailRow[];
}

export default function AttemptsReview({ assessmentId }: { assessmentId: string }) {
  const [rows, setRows] = useState<AttemptRow[]>([]);
  const [needsJustify, setNeedsJustify] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, { score: string; note: string; essay: Record<string, string> }>>({});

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

  async function approveAll() {
    setBusyId("all");
    setError(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/attempts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approve_all: true }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; blocked_essay?: number };
      if (!response.ok) { setError(data.error ?? "مقدرناش نعتمد الكل."); return; }
      if (data.blocked_essay) setError(`اتعتمد الجاهز. لسه ${data.blocked_essay} تسليم فيه مقالي من غير درجة.`);
      await load();
    } catch { setError("مفيش اتصال. جرّب تاني."); }
    finally { setBusyId(null); }
  }

  async function save(attempt: AttemptRow, approve: boolean) {
    const edit = draft[attempt.id];
    const score = edit?.score ? Number(edit.score) : attempt.score;
    if (Number.isNaN(score) || score < 0) {
      setError("الدرجة لازم تكون رقم موجب.");
      return;
    }
    const essayRows = attempt.detail.filter((row) => row.question_type === "essay");
    const essayScores: Record<string, number> = {};
    for (const row of essayRows) {
      const raw = edit?.essay?.[row.question_id] ?? (row.essay_score === null || row.essay_score === undefined ? "" : String(row.essay_score));
      if (raw === "") {
        if (approve) {
          setError("لسه فيه سؤال مقالي من غير درجة. صحّح كل المقالي قبل الاعتماد.");
          return;
        }
        continue;
      }
      const value = Number(raw);
      if (Number.isNaN(value) || value < 0 || value > row.points) {
        setError(`درجة المقالي لازم تكون بين صفر و${row.points}.`);
        return;
      }
      essayScores[row.question_id] = value;
    }
    setBusyId(attempt.id);
    setError(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/attempts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attempt_id: attempt.id,
          ...(essayRows.length > 0 ? { essay_scores: essayScores } : { score }),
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
      <section className="nz-magic-spot rounded-[20px] bg-[linear-gradient(120deg,#0a2154,#1457e6_70%,#0bb39a_140%)] p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold">اعتمد النتيجة فتدخل التقرير</h2>
            <p className="mt-1 max-w-2xl text-sm leading-7 text-white/80">
              الاختياري اتصحح تلقائيًا. لو فيه مقالي حط درجته الأول. بعد الاعتماد الدرجة تظهر للطالب في «درجاتك عند كل مدرس» وتنضاف لتقاريرك ومتوسط المجموعة، ويوصله إشعار.
            </p>
            <p className="mt-2 text-sm font-extrabold tabular-nums">
              {toArabicDigits(rows.length)} تسليم · {toArabicDigits(rows.filter((r) => r.status !== "approved").length)} مستني اعتمادك · {toArabicDigits(rows.filter((r) => r.status === "approved").length)} معتمدة
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void approveAll()} disabled={busyId === "all" || !rows.some((r) => r.status !== "approved")} className="nz-magic-shine inline-flex min-h-11 items-center gap-2 rounded-[13px] bg-white px-4 text-sm font-extrabold text-[#0a2154] disabled:opacity-50">
              <DemoIcon name="checkCircle" size={16} /> اعتمد كل الجاهز
            </button>
            <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-[13px] border border-white/40 px-3 text-xs font-bold text-white">
              <DemoIcon name="refresh" size={14} /> حدّث
            </button>
          </div>
        </div>
      </section>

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
          essay: {},
        };
        return (
          <section key={attempt.id} className="nz-tcard nz-magic-spot p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <AvatarInitials name={attempt.student_name} tone="teal" />
                <div>
                <p className="text-sm font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{attempt.student_name}{attempt.student_code ? <> — كود الطالب: <span dir="ltr">{attempt.student_code}</span></> : null}</p>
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
                <li key={row.question_id} className={`rounded-[16px] border p-3.5 text-sm ${row.question_type === "essay" || row.correct ? "border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)]" : "border-[#ef5d7a]/40 bg-[light-dark(#fdeef1,#3a1622)]/50"}`}>
                  <p className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                    {row.position}. {row.prompt}
                    {row.question_type === "essay" ? ` (مقالي — ${row.points} درجة)` : ""}
                  </p>
                  {row.question_type === "essay" ? (
                    <div className="mt-2">
                      <p className="whitespace-pre-wrap leading-7 text-[light-dark(#334155,#c3d2ea)]">
                        {row.essay_answer ?? "ماسابش إجابة"}
                      </p>
                      <label className="mt-2 block text-xs font-semibold" htmlFor={`essay-${attempt.id}-${row.question_id}`}>
                        درجة المقالي (من {row.points})
                      </label>
                      <input
                        id={`essay-${attempt.id}-${row.question_id}`}
                        type="number"
                        min={0}
                        max={row.points}
                        step="0.5"
                        value={edit.essay?.[row.question_id] ?? (row.essay_score === null || row.essay_score === undefined ? "" : String(row.essay_score))}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            [attempt.id]: { ...edit, essay: { ...(edit.essay ?? {}), [row.question_id]: event.target.value } },
                          }))
                        }
                        className="mt-1 w-24 rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-[#1457e6]"
                      />
                    </div>
                  ) : (
                    <>
                      <p className="mt-1 text-[light-dark(#334155,#c3d2ea)]">
                        اختار: {row.chosen === null ? "ماسابش إجابة" : row.options[row.chosen] ?? "—"}
                      </p>
                      <p className={`mt-1 flex items-center gap-1.5 font-bold ${row.correct ? "text-[light-dark(#14663a,#7fe3ae)]" : "text-[light-dark(#b02a45,#ff9db2)]"}`}>
                        {row.correct ? <DemoIcon name="check" size={15} aria-hidden="true" /> : <DemoIcon name="x" size={15} aria-hidden="true" />}
                        الصح: {row.correct_index === null ? "—" : row.options[row.correct_index] ?? "—"}
                      </p>
                    </>
                  )}
                  {row.model_answer ? <p className="mt-2 text-sm"><b>الموديل:</b> {row.model_answer}</p> : null}
                  {row.explanation ? (
                    <div className="mt-2 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#f8fafc,#101b31)] px-3 py-2">
                      <p className="text-xs font-extrabold text-[light-dark(#0d43b8,#9dc2ff)]">الشرح</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">{row.explanation}</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              {attempt.detail.some((row) => row.question_type === "essay") ? (
                <p className="text-sm font-semibold">
                  درجة الاختياري (آلي): {attempt.mcq_score ?? "—"} — والنهائية = الاختياري + درجات المقالي اللي تحطها فوق.
                </p>
              ) : (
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
              )}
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
                اعتمد وأضف للتقرير
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
