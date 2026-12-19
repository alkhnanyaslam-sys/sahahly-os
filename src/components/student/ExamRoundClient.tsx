"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Play } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";

interface Question {
  id: number;
  format: string;
  question: string;
  options: string[];
}

export default function ExamRoundClient({
  subjects,
  remaining,
  planLabel,
}: {
  subjects: { subject: string; count: number }[];
  remaining: number | null;
  planLabel: string;
}) {
  const [subject, setSubject] = useState(subjects[0]?.subject ?? "");
  const [round, setRound] = useState<{ id: string; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; total: number; wrong: number; written: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/student/exam-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; round_id?: string; questions?: Question[] }
        | null;
      if (!response.ok || !body?.round_id || !body.questions) {
        setError(body?.error ?? "مقدرناش نبدأ الجولة.");
        return;
      }
      setRound({ id: body.round_id, questions: body.questions });
      setAnswers({});
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!round) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/student/exam-round/${round.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; score?: number; total?: number; wrong?: number; written?: number }
        | null;
      if (!response.ok) {
        setError(body?.error ?? "مقدرناش نسلّم الجولة.");
        return;
      }
      setResult({ score: body?.score ?? 0, total: body?.total ?? 0, wrong: body?.wrong ?? 0, written: body?.written ?? 0 });
      setRound(null);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-danger-50 px-3 py-2 text-xs leading-6 text-danger-700">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="rounded-card border border-line bg-white p-5">
          <p className="text-sm font-bold text-ink">
            {result.total > 0
              ? `نتيجتك: ${toArabicDigits(result.score)} من ${toArabicDigits(result.total)}`
              : "الأسئلة دي كلها مكتوبة، ومستنية تصحيح."}
          </p>
          <p className="mt-1 text-xs leading-6 text-ink-soft">
            {result.written > 0 ? (
              <span className="mt-2 block text-xs font-semibold text-owner-body">
                و{toArabicDigits(result.written)} سؤال مكتوب مستني تصحيح، مش محسوب في الدرجة.
              </span>
            ) : null}
            {result.wrong > 0
              ? `${toArabicDigits(result.wrong)} سؤال غلط راحوا لجدول المراجعة، وهيرجعوا لك على التباعد.`
              : "كل الأسئلة صح. جرّب مادة تانية أو مستوى أصعب."}
          </p>
        </div>
      ) : null}

      {!round ? (
        <div className="rounded-card border border-line bg-white p-5">
          <label htmlFor="round-subject" className="label">
            اختار المادة
          </label>
          {subjects.length === 0 ? (
            <p className="mt-2 text-xs leading-6 text-ink-soft">
              البنك لسه مفيهوش أسئلة. اعمل كويز من مذكراتك الأول، وأسئلته بتتحفظ في البنك وتفتح الجولات.
            </p>
          ) : (
            <>
              <select
                id="round-subject"
                className="input mt-1"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              >
                {subjects.map((item) => (
                  <option key={item.subject} value={item.subject}>
                    {item.subject} ({toArabicDigits(item.count)} سؤال)
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink-muted">
                باقتك: {planLabel}
                {remaining === null ? " · الجولات بلا حد" : ` · باقي لك ${toArabicDigits(remaining)} جولة النهارده`}
              </p>
              <button
                type="button"
                onClick={start}
                disabled={busy}
                className="btn-student mt-3 w-full py-3"
              >
                {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                ابدأ جولة
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {round.questions.map((question, index) => (
            <fieldset key={question.id} className="rounded-card border border-line bg-white p-4">
              <legend className="px-1 text-xs font-bold text-ink-muted">
                سؤال {toArabicDigits(index + 1)}
              </legend>
              <p className="text-sm font-semibold leading-7 text-ink">{question.question}</p>
              <div className="mt-2 space-y-1.5">
                {question.options.map((option, optionIndex) => (
                  <label key={optionIndex} className="flex cursor-pointer items-start gap-2 text-sm text-ink-soft">
                    <input
                      type="radio"
                      name={`q-${question.id}`}
                      checked={answers[String(question.id)] === optionIndex}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [String(question.id)]: optionIndex }))
                      }
                      className="mt-1"
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <button type="button" onClick={submit} disabled={busy} className="btn-student w-full py-3">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            سلّم الجولة
          </button>
        </div>
      )}
    </div>
  );
}
