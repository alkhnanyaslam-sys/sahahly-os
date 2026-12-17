"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { formatScore } from "@/lib/utils";

interface Question {
  id: string;
  subject: string;
  topic: string | null;
  question: string;
  options: unknown;
}

interface AnswerResult {
  correct: boolean;
  correct_index: number;
  explanation: string;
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

  const loadNext = useCallback(async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setChosen(null);
    try {
      const res = await fetch("/api/student/review", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "تعذر التحميل.");
      setDue(json.due ?? 0);
      const next = (json.questions ?? [])[0] ?? null;
      setQuestion(next);
      setDone(!next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر التحميل.");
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
      if (!res.ok) throw new Error(json?.error ?? "تعذر تسجيل الإجابة.");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تسجيل الإجابة.");
      setChosen(null);
    } finally {
      setLoading(false);
    }
  }

  const options = Array.isArray(question?.options) ? (question.options as string[]) : [];

  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-ink">مراجعة أخطائك</h2>
        <span className="rounded-pill bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
          {formatScore(due)} للمراجعة
        </span>
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">
          {error}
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
          جارٍ التحميل...
        </p>
      ) : question ? (
        <div className="mt-3">
          <p className="text-xs font-semibold text-ink-muted">
            {question.subject}
            {question.topic ? ` · ${question.topic}` : ""}
          </p>
          <p className="mt-2 text-sm font-semibold leading-7 text-ink">{question.question}</p>

          <div className="mt-3 space-y-2">
            {options.map((option, index) => {
              const isChosen = chosen === index;
              const isRight = result && index === result.correct_index;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => answer(index)}
                  disabled={Boolean(result) || loading}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-right text-sm transition-colors ${
                    isRight
                      ? "border-success-600 bg-success-50 text-success-700"
                      : isChosen
                        ? "border-danger-600 bg-danger-50 text-danger-700"
                        : "border-line bg-white text-ink hover:bg-surface-muted"
                  }`}
                >
                  <span>{option}</span>
                  {isRight ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
                  {isChosen && !isRight ? <XCircle size={16} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>

          {result ? (
            <div className="mt-3 rounded-xl bg-surface-muted p-3">
              <p className={`text-sm font-bold ${result.correct ? "text-success-700" : "text-danger-700"}`}>
                {result.correct ? "إجابة صحيحة" : "إجابة غير صحيحة"}
              </p>
              {result.explanation ? (
                <p className="mt-1 text-sm leading-7 text-ink-soft">{result.explanation}</p>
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
