"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { formatScore } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { isolateNotation } from "@/lib/text-dir";
import { subjectLabel } from "@/lib/utils";
import { DemoIcon } from "@/components/DemoIcon";

interface Question {
  id: string;
  subject: string;
  topic: string | null;
  question: string;
  options: unknown;
  format?: string;
  model_answer?: string;
  scoring_points?: string[];
  answer_status?: string | null;
}

interface AnswerResult {
  correct: boolean;
  correct_index: number | null;
  accepted_indices?: number[];
  explanation: string;
  model_answer?: string;
  scoring_points?: string[];
  missed_points?: number[];
}

/**
 * حلقة المراجعة: تُقرأ أسئلة أخطأ فيها الطالب، وتُصحَّح على السيرفر،
 * ثم تُجدول نفسها لموعد أبعد كل مرة يصيب فيها. لا توليد ولا نموذج لغوي.
 */
export default function ReviewCard({ initialDue }: { initialDue: number }) {
  const [due, setDue] = useState(initialDue);
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [written, setWritten] = useState("");
  const [showModel, setShowModel] = useState(false);
  const [revealed, setRevealed] = useState<{ model_answer: string; scoring_points: string[]; explanation: string } | null>(null);
  const [hitPoints, setHitPoints] = useState<number[]>([]);

  const loadNext = useCallback(async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setChosen(null);
    setWritten("");
    setShowModel(false);
    setRevealed(null);
    setHitPoints([]);
    try {
      const res = await fetch("/api/student/review", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نحمّله.");
      setDue(json.due ?? 0);
      const next = (json.questions ?? [])[0] ?? null;
      setQuestion(next);
      setDone(!next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نحمّله.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialDue > 0) void loadNext();
  }, [initialDue, loadNext]);

  async function answer(index: number) {
    if (!question || result || loading) return;
    setChosen(index);
    setLoading(true);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: question.id, chosen_index: index }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نسجّل إجابتك.");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نسجّل إجابتك.");
      setChosen(null);
    } finally {
      setLoading(false);
    }
  }

  async function selfMark() {
    if (!question || result || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: question.id, hit_points: hitPoints }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نسجّل تقييمك.");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نسجّل تقييمك.");
    } finally {
      setLoading(false);
    }
  }

  async function revealWritten() {
    if (!question || loading || written.trim().length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: question.id, reveal_written: true, answer_text: written }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نكشف الإجابة.");
      setRevealed({
        model_answer: json.model_answer ?? "",
        scoring_points: json.scoring_points ?? [],
        explanation: json.explanation ?? "",
      });
      setShowModel(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نكشف الإجابة.");
    } finally {
      setLoading(false);
    }
  }

  async function selfCorrect(correct: boolean) {
    if (!question || result || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/student/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: question.id, self_correct: correct }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نسجّل تقييمك.");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نسجّل تقييمك.");
    } finally {
      setLoading(false);
    }
  }

  const isWritten = Boolean(question?.format && question.format !== "mcq");
  const points = revealed?.scoring_points ?? [];
  const options = Array.isArray(question?.options) ? (question.options as string[]) : [];

  return (
    <SectionCard
      title="مراجعة أخطائك"
      subtitle="أسئلة غلطت فيها وراجعة لك في وقتها"
      icon="target"
      tone="violet"
      action={<StatusPill tone="violet" dot={false}>{formatScore(due)} للمراجعة</StatusPill>}
      bodyClassName="p-4 sm:p-5"
    >

      {error ? (
        <p role="alert" className="alert-error mt-3">
          {error}
        </p>
      ) : null}

      {!question && !error && !done ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-11 w-full" />
          <span className="sr-only">بنجهّز سؤال من أخطائك…</span>
        </div>
      ) : null}

      {done ? (
        <EmptyState
          icon="checkCircle"
          tone="teal"
          title="خلصت أخطاء النهاردة"
          body="أي سؤال تغلط فيه بعد كده هيرجع لك هنا في وقته."
          action={
            <Link href="/student/quiz/new" className="btn py-2.5">
              <DemoIcon name="restart" size={15} />
              كويز جديد على درس تاني
            </Link>
          }
        />
      ) : loading && !question ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-11 w-full" />
          <span className="sr-only">بيتحمّل سؤال المراجعة…</span>
        </div>
      ) : question ? (
        <div className="mt-3">
          <p className="text-xs font-semibold text-ink-muted">
            {subjectLabel(question.subject)}
            {question.topic ? ` · ${question.topic}` : ""}
          </p>
          <p className={`mt-2 text-sm font-semibold leading-7 text-ink ${bidi(question.question).align}`} dir={bidi(question.question).dir}>
            {isolateNotation(question.question)}
          </p>

          {isWritten ? (
            <div className="mt-3">
              <p className="alert-warning text-xs leading-6">
                <DemoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
                سؤال متولّد، راجع الإجابة بنفسك. لو فيها خطأ، بلّغنا.
              </p>

              <textarea
                value={written}
                onChange={(event) => setWritten(event.target.value)}
                rows={5}
                placeholder="اكتب إجابتك زي ما كنت هتكتبها في الامتحان..."
                className="input mt-2 resize-y leading-7"
                disabled={Boolean(result)}
              />

              {!showModel ? (
                <button
                  type="button"
                  onClick={() => void revealWritten()}
                  disabled={loading || written.trim().length === 0}
                  className="btn line mt-2 w-full py-2.5"
                >
                  {written.trim().length === 0 ? "اكتب إجابتك الأول وبعدها شوف النموذج" : "أظهر الإجابة"}
                </button>
              ) : (
                <div className="mt-3">
                  <p className="text-xs font-bold text-[var(--d-blue-d)]">
                    الإجابة
                  </p>
                  <p
                    className={`mt-1 whitespace-pre-wrap rounded-control bg-[var(--d-blue-soft)] px-3 py-2 text-sm leading-7 text-ink-soft ${bidi(revealed?.model_answer).align}`}
                    dir={bidi(revealed?.model_answer).dir}
                  >
                    {revealed?.model_answer}
                  </p>
                  {revealed?.explanation && revealed.explanation !== revealed.model_answer ? (
                    <div className="explanation mt-3">
                      <p className="text-sm font-bold">الشرح</p>
                      <p className="mt-1 text-sm leading-7 text-ink-soft">{revealed.explanation}</p>
                    </div>
                  ) : null}
{points.length > 0 ? (
                  <>
                  <p className="mt-3 text-xs font-bold text-ink">علّم النقاط اللي إجابتك غطتها</p>
                  <ul className="mt-2 space-y-1.5">
                    {points.map((point, index) => {
                      const checked = hitPoints.includes(index);
                      return (
                        <li key={index}>
                          <button
                            type="button"
                            onClick={() =>
                              setHitPoints((prev) =>
                                prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
                              )
                            }
                            aria-pressed={checked}
                            disabled={Boolean(result)}
                            data-state={checked ? "correct" : undefined}
                            className="option text-sm"
                          >
                            {checked ? (
                              <DemoIcon name="check-circle" size={16} className="mt-0.5 shrink-0" />
                            ) : (
                              <span className="mt-0.5 size-4 shrink-0 rounded-full border border-line" aria-hidden="true" />
                            )}
                            <span className={bidi(point).align} dir={bidi(point).dir}>{point}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {!result ? (
                    <button type="button" onClick={() => void selfMark()} disabled={loading} className="btn mt-3 w-full py-2.5">
                      احفظ تقييمي
                    </button>
                  ) : null}
                  </>
                ) : !result ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void selfCorrect(true)} disabled={loading} className="btn line px-4 py-2.5">
                      إجابتي صح
                    </button>
                    <button type="button" onClick={() => void selfCorrect(false)} disabled={loading} className="btn px-4 py-2.5">
                      إجابتي غلط — خليها في أخطائي
                    </button>
                  </div>
                ) : null}
                </div>
              )}

              {result ? (
                <div className="explanation mt-3">
                  <p className={`text-sm font-bold ${result.correct ? "text-[var(--d-green)]" : "text-[var(--d-rose)]"}`}>
                    {result.correct
                      ? "إجابة صحيحة — غطيت المطلوب"
                      : (result.missed_points ?? []).length > 0
                        ? `فاتك ${(result.missed_points ?? []).length} نقطة، والسؤال رجع لقائمة المراجعة`
                        : "إجابة غير صحيحة، والسؤال رجع لقائمة المراجعة"}
                  </p>
                  {result.explanation ? (
                    <p className="mt-1 text-sm leading-7 text-ink-soft">{result.explanation}</p>
                  ) : null}
                  <button type="button" onClick={() => void loadNext()} className="btn mt-3 w-full py-2.5">
                    <DemoIcon name="restart" size={15} />
                    السؤال التالي
                  </button>
                </div>
              ) : null}

            </div>
          ) : (
          <div className="mt-3 space-y-2">
            {options.map((option, index) => {
              const isChosen = chosen === index;
              const isRight = result && (result.accepted_indices?.length ? result.accepted_indices.includes(index) : index === result.correct_index);
              return (
                <button
                  key={index}
                  type="button"
                  dir={bidi(option).dir}
                  onClick={() => answer(index)}
                  disabled={Boolean(result) || loading}
                  data-state={isRight ? "correct" : isChosen ? "wrong" : undefined}
                  className={`option items-center justify-between text-sm ${bidi(option).dir === "ltr" ? "text-left" : "text-right"}`}
                >
                  <span>{isolateNotation(option)}</span>
                  {isRight ? <DemoIcon name="check-circle" size={16} /> : null}
                  {isChosen && !isRight ? <DemoIcon name="x-circle" size={16} /> : null}
                </button>
              );
            })}
          </div>
          )}

          {!isWritten && result ? (
            <div className="explanation mt-3">
              <p className={`text-sm font-bold ${result.correct ? "text-[var(--d-green)]" : "text-[var(--d-rose)]"}`}>
                {result.correct ? "إجابة صحيحة" : "إجابة غير صحيحة — ولسه في قائمة أخطائك لحد ما تثبت"}
              </p>
              {result.explanation ? (
                <p className={`mt-1 text-sm leading-7 text-ink-soft ${bidi(result.explanation).align}`} dir={bidi(result.explanation).dir}>
                  {result.explanation}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => void loadNext()}
                className="btn mt-3 w-full py-2.5"
              >
                <DemoIcon name="restart" size={15} />
                السؤال التالي
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
