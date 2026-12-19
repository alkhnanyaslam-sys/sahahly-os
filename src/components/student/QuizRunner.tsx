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
        <div className="card border-emerald-200 bg-emerald-50 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-800">
            <CheckCircle2 size={16} /> اتسلّم
          </p>
          <p className="mt-1 text-sm leading-7 text-emerald-900">
            إجاباتك اتسجلت. الدرجة المبدئية {result.score} من {result.max_score}، والدرجة النهائية بيد المدرس.
            {needsJustify ? " والتعليل اللي كتبته بيراجعه المدرس بنفسه." : ""}
          </p>
          {attempt?.teacher_note ? (
            <p className="mt-2 rounded-lg bg-white p-3 text-sm text-slate-700">
              ملاحظة المدرس: {attempt.teacher_note}
            </p>
          ) : null}
        </div>
      ) : null}

      <ol className="space-y-4">
        {questions.map((question) => (
          <li key={question.id} className="card p-4">
            <p className="text-sm font-bold leading-7 text-slate-800">
              {question.position}. {question.prompt}
            </p>
            <div className="mt-3 space-y-2">
              {question.options.map((option, index) => {
                const selected = answers[question.id] === index;
                return (
                  <button
                    key={index}
                    type="button"
                    disabled={submitted}
                    onClick={() => setAnswers((current) => ({ ...current, [question.id]: index }))}
                    className={
                      "flex w-full items-center gap-3 rounded-lg border p-3 text-right text-sm transition " +
                      (selected
                        ? "border-sky-400 bg-sky-50 font-semibold text-sky-900"
                        : "border-slate-200 text-slate-700 hover:border-slate-300") +
                      (submitted ? " opacity-70" : "")
                    }
                  >
                    <span
                      className={
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs " +
                        (selected ? "border-sky-500 bg-sky-500 text-white" : "border-slate-300 text-slate-500")
                      }
                    >
                      {["أ", "ب", "ج", "د", "هـ", "و"][index] ?? index + 1}
                    </span>
                    <span className="leading-6">{option}</span>
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

      {needsJustify ? (
        <div className="card p-4">
          <label htmlFor="justify" className="label">
            علّل إجابتك (الاختبار ده بيطلب تعليل)
          </label>
          <textarea
            id="justify"
            value={justify}
            onChange={(event) => setJustify(event.target.value)}
            disabled={submitted}
            rows={4}
            className="input mt-2 w-full leading-7"
            placeholder="اكتب هنا ليه اخترت الإجابة دي."
          />
          <p className="mt-1 text-xs text-slate-500">التعليل بيتصحح يدوي بيد المدرس، مش بيتحسب آلي.</p>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>
      ) : null}

      {!submitted ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <span className="text-sm text-slate-600">
              جاوبت {answeredCount} من {questions.length}
            </span>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || answeredCount === 0}
              className="btn-student px-5 py-2.5 text-sm"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              سلّم الإجابات
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
