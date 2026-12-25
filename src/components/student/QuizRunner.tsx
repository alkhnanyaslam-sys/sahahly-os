"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";

interface Question {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  points: number;
}

interface Attempt {
  answers: Record<string, number>;
  justify_text: string | null;
  score: number;
  max_score: number;
  status: string;
  submitted_at: string;
  teacher_note: string | null;
}

export default function QuizRunner({
  assessmentId,
  title,
  needsJustify,
  questions,
  attempt,
}: {
  assessmentId: string;
  title: string;
  needsJustify: boolean;
  questions: Question[];
  attempt: Attempt | null;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(attempt?.answers ?? {});
  const [justify, setJustify] = useState(attempt?.justify_text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; max_score: number } | null>(
    attempt ? { score: Number(attempt.score), max_score: Number(attempt.max_score) } : null
  );
  const [submitted, setSubmitted] = useState(Boolean(attempt));

  const answeredCount = Object.keys(answers).length;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/student/assessments/${assessmentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, justify_text: justify }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        score?: number;
        max_score?: number;
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "مقدرناش نسجّل إجابتك. جرّب تاني.");
        return;
      }
      setResult({ score: data.score ?? 0, max_score: data.max_score ?? 0 });
      setSubmitted(true);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 pb-24">
      {submitted && result ? (
        <div className="alert-success flex-col items-stretch">
          <p className="flex items-center gap-2 font-bold">
            <CheckCircle2 size={16} aria-hidden="true" /> اتسلّم
          </p>
          <p className="mt-1 leading-7">
            إجاباتك اتسجلت. الدرجة المبدئية {result.score} من {result.max_score}، والدرجة النهائية بيد المدرس.
            {needsJustify ? " والتعليل اللي كتبته بيراجعه المدرس بنفسه." : ""}
          </p>
          {attempt?.teacher_note ? (
            <p className="explanation mt-3">
              ملاحظة المدرس: {attempt.teacher_note}
            </p>
          ) : null}
        </div>
      ) : null}

      <ol className="space-y-4">
        {questions.map((question) => (
          <li key={question.id} className="card p-4 sm:p-5">
            <h2 style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.8, marginBottom: "1.2rem", wordBreak: "break-word" }}>
              <span className="text-ink-muted">{question.position}. </span>
              {question.prompt}
            </h2>
            <div className="grid" style={{ gap: ".7rem" }}>
              {question.options.map((option, index) => {
                const selected = answers[question.id] === index;
                return (
                  <button
                    key={index}
                    type="button"
                    disabled={submitted}
                    aria-pressed={selected}
                    data-state={selected ? "selected" : undefined}
                    onClick={() => setAnswers((current) => ({ ...current, [question.id]: index }))}
                    className="option"
                  >
                    <span className="letter" aria-hidden="true">
                      {["أ", "ب", "ج", "د", "هـ", "و"][index] ?? index + 1}
                    </span>
                    <span className="min-w-0 break-words">{option}</span>
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

      {needsJustify ? (
        <div className="card p-4 sm:p-5">
          <label htmlFor="justify" className="label">
            علّل إجابتك (الاختبار ده بيطلب تعليل)
          </label>
          <textarea
            id="justify"
            value={justify}
            onChange={(event) => setJustify(event.target.value)}
            disabled={submitted}
            rows={4}
            className="input mt-2 leading-8"
            placeholder="اكتب هنا ليه اخترت الإجابة دي."
          />
          <p className="field-hint">التعليل بيتصحح يدوي بيد المدرس، مش بيتحسب آلي.</p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="alert-error">{error}</p>
      ) : null}

      {!submitted ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface p-3">
          <div className="mx-auto max-w-3xl">
            <div
              className="bar"
              role="progressbar"
              aria-valuenow={answeredCount}
              aria-valuemin={0}
              aria-valuemax={questions.length}
              aria-label="الأسئلة اللي جاوبتها"
            >
              <div
                
                style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-ink-soft">
              جاوبت {answeredCount} من {questions.length}
            </span>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || answeredCount === 0}
              className="btn px-5"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              سلّم الإجابات
            </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
