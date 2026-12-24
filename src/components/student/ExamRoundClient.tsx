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
        <p role="alert" className="alert-error">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="surface-navy rounded-panel p-5">
          <p className="text-base font-extrabold text-white">
            {result.total > 0
              ? `نتيجتك: ${toArabicDigits(result.score)} من ${toArabicDigits(result.total)}`
              : "الأسئلة دي كلها مكتوبة، ومستنية تصحيح."}
          </p>
          <p className="mt-1 text-sm leading-7 text-white/75">
            {result.written > 0 ? (
              <span className="mt-2 block text-xs font-semibold text-white/70">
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
        <div className="panel p-5">
          <label htmlFor="round-subject" className="label">
            اختار المادة
          </label>
          {subjects.length === 0 ? (
            <div className="empty-state mt-3">
              <p className="text-sm font-semibold text-ink">البنك لسه مفيهوش أسئلة</p>
              <p className="text-sm leading-7">اعمل كويز من مذكراتك الأول، وأسئلته بتتحفظ في البنك وتفتح الجولات.</p>
            </div>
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
                className="btn-teal mt-4 min-h-14 w-full text-base font-extrabold"
              >
                {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                ابدأ جولة
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={Object.keys(answers).length}
            aria-valuemin={0}
            aria-valuemax={round.questions.length}
            aria-label="الأسئلة اللي جاوبتها"
          >
            <div
              className="progress-fill"
              style={{ width: `${round.questions.length ? (Object.keys(answers).length / round.questions.length) * 100 : 0}%` }}
            />
          </div>
          <p className="text-sm font-semibold text-ink-soft">
            جاوبت {toArabicDigits(Object.keys(answers).length)} من {toArabicDigits(round.questions.length)}
          </p>
          {round.questions.map((question, index) => (
            <fieldset key={question.id} className="card p-4 sm:p-5">
              <legend className="px-1 text-xs font-bold text-ink-muted">
                سؤال {toArabicDigits(index + 1)} من {toArabicDigits(round.questions.length)}
              </legend>
              <p className="question-text break-words">{question.question}</p>
              <div className="mt-4 space-y-2.5">
                {question.options.map((option, optionIndex) => {
                  const selected = answers[String(question.id)] === optionIndex;
                  return (
                  <label
                    key={optionIndex}
                    data-state={selected ? "selected" : undefined}
                    className="option cursor-pointer"
                  >
                    <input
                      type="radio"
                      name={`q-${question.id}`}
                      checked={selected}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [String(question.id)]: optionIndex }))
                      }
                      className="sr-only"
                    />
                    <span className="option-key" aria-hidden="true">
                      {["أ", "ب", "ج", "د", "هـ", "و"][optionIndex] ?? optionIndex + 1}
                    </span>
                    <span className="min-w-0 break-words">{option}</span>
                  </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <button type="button" onClick={submit} disabled={busy} className="btn-teal min-h-14 w-full text-base font-extrabold">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            سلّم الجولة
          </button>
        </div>
      )}
    </div>
  );
}
