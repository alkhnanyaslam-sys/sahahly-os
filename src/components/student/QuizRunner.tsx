"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DemoIcon, DemoSpinner } from "@/components/DemoIcon";

interface Question {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  points: number;
  question_type?: "mcq" | "essay";
  image_url?: string | null;
}

export interface AssessmentReviewItem {
  question_id: string;
  position: number;
  prompt: string;
  options: string[];
  question_type: "mcq" | "essay";
  points: number;
  chosen: number | null;
  correct_index: number | null;
  is_correct: boolean | null;
  essay_answer: string | null;
  essay_score: number | null;
  explanation: string;
  model_answer: string | null;
}

interface Attempt {
  answers: Record<string, number>;
  essay_answers?: Record<string, string>;
  essay_scores?: Record<string, number>;
  mcq_score?: number | null;
  justify_text: string | null;
  score: number;
  max_score: number;
  status: string;
  submitted_at: string;
  teacher_note: string | null;
}

export default function QuizRunner({
  assessmentId, title, needsJustify, questions, attempt, review = null,
  studentCode = "", durationMinutes = null, startedAt = null,
}: {
  assessmentId: string; title: string; needsJustify: boolean;
  questions: Question[]; attempt: Attempt | null;
  /** مراجعة ما بعد الاعتماد بس؛ null قبل الاعتماد فمفيش مفتاح يتسرب. */
  review?: AssessmentReviewItem[] | null;
  studentCode?: string; durationMinutes?: number | null; startedAt?: string | null;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(attempt?.answers ?? {});
  const [essayAnswers, setEssayAnswers] = useState<Record<string, string>>(attempt?.essay_answers ?? {});
  const [started, setStarted] = useState(Boolean(attempt || startedAt));
  const [code, setCode] = useState(studentCode);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(
    startedAt && durationMinutes ? Date.parse(startedAt) + durationMinutes * 60000 : null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const autoSubmitted = useRef(false);
  const [justify, setJustify] = useState(attempt?.justify_text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; max_score: number } | null>(
    attempt ? { score: Number(attempt.score), max_score: Number(attempt.max_score) } : null
  );
  const [submitted, setSubmitted] = useState(Boolean(attempt));

  const essayQuestions = questions.filter((q) => q.question_type === "essay");
  const mcqQuestions = questions.filter((q) => q.question_type !== "essay");
  const answeredCount =
    mcqQuestions.filter((q) => typeof answers[q.id] === "number").length +
    essayQuestions.filter((q) => (essayAnswers[q.id] ?? "").trim().length >= 10).length;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/student/assessments/${assessmentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_code: code, answers, essay_answers: essayAnswers, justify_text: justify }),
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

  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (!started || submitted || !deadlineAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0 && !autoSubmitted.current) {
        autoSubmitted.current = true;
        void submitRef.current();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [started, submitted, deadlineAt]);

  async function start() {
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/student/assessments/${assessmentId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_code: code }),
      });
      const data = await response.json().catch(() => ({})) as { started_at?: string; duration_minutes?: number | null; error?: string };
      if (!response.ok) { setError(data.error ?? "مقدرناش نبدأ."); return; }
      if (data.started_at && data.duration_minutes) setDeadlineAt(Date.parse(data.started_at) + data.duration_minutes * 60000);
      setStarted(true);
      try { await document.documentElement.requestFullscreen(); } catch { /* اختياري */ }
    } catch { setError("مفيش اتصال. جرّب تاني."); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 pb-24">
      {submitted && result ? (
        <div className="alert-success flex-col items-stretch">
          <p className="flex items-center gap-2 font-bold">
            <DemoIcon name="check-circle" size={16} /> اتسلّم
          </p>
          <p className="mt-1 leading-7">
            إجاباتك اتسجلت.{" "}
            {attempt?.status === "approved"
              ? `نتيجتك النهائية ${result.score} من ${result.max_score}.`
              : essayQuestions.length > 0
                ? `درجة الاختياري ${attempt?.mcq_score ?? result.score}، والمقالي بيراجعه المدرس بنفسه وبعدها تظهر النتيجة النهائية من ${result.max_score}.`
                : `الدرجة المبدئية ${result.score} من ${result.max_score}، والدرجة النهائية بيد المدرس.`}
            {needsJustify && essayQuestions.length === 0 ? " والتعليل اللي كتبته بيراجعه المدرس بنفسه." : ""}
          </p>
          {attempt?.teacher_note ? (
            <p className="explanation mt-3">
              ملاحظة المدرس: {attempt.teacher_note}
            </p>
          ) : null}
        </div>
      ) : null}

      {started && !submitted && secondsLeft !== null ? (
        <p role="timer" className="alert-success" style={{ justifyContent: "center", fontWeight: 800 }}>
          الوقت المتبقي: {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
        </p>
      ) : null}
      {!started ? (
        <div className="card p-5 text-center">
          <h2 style={{ fontSize: "1.3rem", fontWeight: 700, marginBottom: ".6rem" }}>{title}</h2>
          <p className="leading-7">
            {mcqQuestions.length} سؤال اختياري بيتصحح آليًا
            {essayQuestions.length > 0 ? ` و${essayQuestions.length} سؤال مقالي بيصححه المدرس` : ""}.
            الإجابات الصح مش بتظهر قبل التسليم.
            {durationMinutes ? ` مدة الحل ${durationMinutes} دقيقة من لحظة البدء.` : ""}
          </p>
          <label className="label" htmlFor="assessment-student-code" style={{ display: "block", marginTop: "1rem" }}>اكتب كودك عند مدرس التقييم</label>
          <input id="assessment-student-code" dir="ltr" value={code} onChange={(event) => setCode(event.target.value)} className="input" style={{ maxWidth: 320, margin: ".4rem auto 0", textAlign: "center" }} autoComplete="off" />
          {error ? <p role="alert" className="alert-error" style={{ marginTop: ".8rem" }}>{error}</p> : null}
          <button type="button" disabled={busy || code.trim().length < 4} onClick={() => void start()} className="btn px-6 mt-4">
            {busy ? <DemoSpinner size={16} /> : null} ابدأ الكويز الإلكتروني
          </button>
        </div>
      ) : null}

      {started ? (
      <ol className="space-y-4">
        {questions.map((question) => (
          <li key={question.id} className="card p-4 sm:p-5">
            <h2 style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.8, marginBottom: "1.2rem", wordBreak: "break-word" }}>
              <span className="text-ink-muted">{question.position}. </span>
              {question.prompt}
            </h2>
            {question.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={question.image_url} alt="صورة السؤال" className="mb-4 max-h-96 w-auto rounded-xl" />
            ) : null}
            {question.question_type === "essay" ? (
              <div>
                <label htmlFor={`essay-${question.id}`} className="label">
                  إجابتك المقالي ({question.points} درجة — بيصححها المدرس)
                </label>
                <textarea
                  id={`essay-${question.id}`}
                  value={essayAnswers[question.id] ?? ""}
                  onChange={(event) =>
                    setEssayAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                  }
                  disabled={submitted}
                  rows={5}
                  className="input mt-2 leading-8"
                  placeholder="اكتب إجابتك هنا بالتفصيل."
                />
                {review && typeof attempt?.essay_scores?.[question.id] === "number" ? (
                  <p className="field-hint">درجة المدرس للمقالي: {attempt.essay_scores[question.id]} من {question.points}</p>
                ) : null}
              </div>
            ) : (
            <div className="grid" style={{ gap: ".7rem" }}>
              {question.options.map((option, index) => {
                const selected = answers[question.id] === index;
                const reviewItem = review?.find((entry) => entry.question_id === question.id);
                const isCorrectOption = reviewItem?.correct_index === index;
                return (
                  <button
                    key={index}
                    type="button"
                    disabled={submitted}
                    aria-pressed={selected}
                    data-state={reviewItem ? (isCorrectOption ? "correct" : selected ? "wrong" : undefined) : selected ? "selected" : undefined}
                    onClick={() => setAnswers((current) => ({ ...current, [question.id]: index }))}
                    className="option"
                  >
                    <span className="letter" aria-hidden="true">
                      {["أ", "ب", "ج", "د", "هـ", "و"][index] ?? index + 1}
                    </span>
                    <span className="min-w-0 break-words">{option}</span>
                    {reviewItem && isCorrectOption && selected ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك — صح)</span>
                    ) : reviewItem && isCorrectOption ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(الإجابة الصحيحة)</span>
                    ) : reviewItem && selected ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك)</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            )}
            {(() => {
              const item = review?.find((entry) => entry.question_id === question.id);
              if (!item) return null;
              return (
                <div className="mt-4 space-y-3">
                  {item.question_type === "mcq" ? (
                    <p>
                      <span className={`pill ${item.is_correct ? "green" : "rose"}`}>
                        {item.is_correct ? "✓ صح" : "✗ غلط"}
                      </span>
                      {item.is_correct === false ? (
                        <span className="ms-2 text-xs font-semibold">اتضاف لقائمة أخطائك</span>
                      ) : null}
                    </p>
                  ) : item.essay_score !== null ? (
                    <p className="field-hint">درجة المدرس للمقالي: {item.essay_score} من {item.points}</p>
                  ) : null}
                  {item.question_type === "essay" && item.model_answer ? (
                    <div className="explanation">
                      <p className="font-bold">نموذج الإجابة</p>
                      <p className="whitespace-pre-wrap leading-8">{item.model_answer}</p>
                    </div>
                  ) : null}
                  <div className="explanation">
                    <p className="font-bold">الشرح</p>
                    <p className="whitespace-pre-wrap leading-8">{item.explanation}</p>
                  </div>
                </div>
              );
            })()}
          </li>
        ))}
      </ol>
      ) : null}

      {started && needsJustify && essayQuestions.length === 0 ? (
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

      {started && !submitted ? (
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
              {busy ? <DemoSpinner size={16} /> : <DemoIcon name="send" size={16} />}
              سلّم الإجابات
            </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
