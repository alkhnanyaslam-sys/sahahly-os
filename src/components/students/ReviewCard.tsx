"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { formatScore } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { isolateNotation } from "@/lib/text-dir";
import { subjectLabel } from "@/lib/utils";
import { answerProvenance } from "@/lib/answer-provenance";

interface Question {
  id: string;
  subject: string;
  topic: string | null;
  question: string;
  options: unknown;
  format?: string;
  model_answer?: string;
  scoring_points?: string[];
  /** null يعني مش معروف، وبيتعرض باسم أضعف: «الإجابة المرجّحة». */
  answer_status?: string | null;
}

interface AnswerResult {
  correct: boolean;
  correct_index: number | null;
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
  const [hitPoints, setHitPoints] = useState<number[]>([]);

  const loadNext = useCallback(async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setChosen(null);
    setWritten("");
    setShowModel(false);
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

  // الوسم بيتحسب من الحالة، والبطاقة مش عندها المصدر (student_mistakes مفيهاش
  // source_book)، فإجابة الوزارة هنا بتتسمّى «إجابة منشورة» زي أي إجابة مطبوعة.
  // الاتجاه آمن: بينقص ولا بيدّعي.
  const provenance = answerProvenance({ status: question?.answer_status ?? "" });

  const isWritten = Boolean(question?.format && question.format !== "mcq");
  const points = question?.scoring_points ?? [];
  const options = Array.isArray(question?.options) ? (question.options as string[]) : [];

  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-ink">مراجعة أخطائك</h2>
        <span className="rounded-pill bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">
          {formatScore(due)} للمراجعة
        </span>
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">
          {error}
        </p>
      ) : null}

      {!question && !error && !done ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          بنجهّز سؤال من أخطائك…
        </p>
      ) : null}

      {done ? (
        <div className="mt-3">
          <p className="text-sm leading-7 text-ink-soft">
            خلصت أخطاء النهاردة. أي سؤال تغلط فيه بعد كده هيرجع لك هنا في وقته.
          </p>
          <Link href="/student/quiz/new" className="btn-student mt-3 w-full py-2.5">
            <RotateCcw size={15} aria-hidden="true" />
            كويز جديد على درس تاني
          </Link>
        </div>
      ) : loading && !question ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          بيتحمّل...
        </p>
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
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                {provenance.official
                  ? "سؤال متولّد، راجع الإجابة النموذجية بنفسك. لو فيها خطأ، بلّغنا."
                  : "سؤال متولّد، راجع الإجابة المرجّحة بنفسك. لو فيها خطأ، بلّغنا."}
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
                <button type="button" onClick={() => setShowModel(true)} className="btn-secondary mt-2 w-full py-2.5">
                  {provenance.official ? "أظهر نموذج الإجابة" : "أظهر الإجابة المرجّحة"}
                </button>
              ) : (
                <div className="mt-3">
                  {/* الوسم هنا مش ثنائي: «الإجابة المرجّحة» كانت بتتقال على
                      إجابة من كتاب تجاري وعلى إجابة مولّدة بالحساب، فالاتنين
                      كانوا بيبانوا بنفس السلطة. الوسم بيفرّقهم. */}
                  <p className="text-xs font-bold text-sky-800">
                    {provenance.official ? "نموذج الإجابة" : "الإجابة المرجّحة"}
                  </p>
                  {provenance.badge ? (
                    <p className="mt-1 text-xs leading-6 text-ink-muted">
                      <span className="font-bold">{provenance.badge}</span>
                      {provenance.note ? <span> — {provenance.note}</span> : null}
                    </p>
                  ) : null}
                  <p
                    className={`mt-1 whitespace-pre-wrap rounded-lg bg-sky-50 px-3 py-2 text-sm leading-7 text-ink-soft ${bidi(question?.model_answer).align}`}
                    dir={bidi(question?.model_answer).dir}
                  >
                    {question?.model_answer}
                  </p>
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
                            className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-right text-sm transition-colors ${
                              checked
                                ? "border-success-600 bg-success-50 text-success-700"
                                : "border-line bg-white text-ink-soft hover:bg-surface-muted"
                            }`}
                          >
                            {checked ? (
                              <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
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
                    <button type="button" onClick={() => void selfMark()} disabled={loading} className="btn-student mt-3 w-full py-2.5">
                      احفظ تقييمي
                    </button>
                  ) : null}
                  </>
                ) : null}
                </div>
              )}

              {result ? (
                <div className="mt-3 rounded-xl bg-surface-muted p-3">
                  <p className={`text-sm font-bold ${result.correct ? "text-success-700" : "text-danger-700"}`}>
                    {result.correct
                      ? "غطيت كل نقاط الإجابة"
                      : `فاتك ${(result.missed_points ?? []).length} نقطة، والسؤال رجع لقائمة المراجعة`}
                  </p>
                  <button type="button" onClick={() => void loadNext()} className="btn-student mt-3 w-full py-2.5">
                    <RotateCcw size={15} aria-hidden="true" />
                    السؤال التالي
                  </button>
                </div>
              ) : null}

            </div>
          ) : (
          <div className="mt-3 space-y-2">
            {options.map((option, index) => {
              const isChosen = chosen === index;
              const isRight = result && index === result.correct_index;
              return (
                <button
                  key={index}
                  type="button"
                  dir={bidi(option).dir}
                  onClick={() => answer(index)}
                  disabled={Boolean(result) || loading}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-sm transition-colors ${
                    bidi(option).dir === "ltr" ? "text-left" : "text-right"} ${
                    isRight
                      ? "border-success-600 bg-success-50 text-success-700"
                      : isChosen
                        ? "border-danger-600 bg-danger-50 text-danger-700"
                        : "border-line bg-white text-ink hover:bg-surface-muted"
                  }`}
                >
                  <span>{isolateNotation(option)}</span>
                  {isRight ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
                  {isChosen && !isRight ? <XCircle size={16} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
          )}

          {!isWritten && result ? (
            <div className="mt-3 rounded-xl bg-surface-muted p-3">
              <p className={`text-sm font-bold ${result.correct ? "text-success-700" : "text-danger-700"}`}>
                {result.correct ? "إجابة صحيحة" : "إجابة غير صحيحة"}
              </p>
              {result.explanation ? (
                <p className={`mt-1 text-sm leading-7 text-ink-soft ${bidi(result.explanation).align}`} dir={bidi(result.explanation).dir}>
                  {result.explanation}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => void loadNext()}
                className="btn-student mt-3 w-full py-2.5"
              >
                <RotateCcw size={15} aria-hidden="true" />
                السؤال التالي
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
