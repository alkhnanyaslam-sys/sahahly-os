"use client";

import { useState } from "react";
import { toArabicDigits } from "@/lib/utils";
import { MathText } from "@/lib/latex";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";
import { SubjectGlyph, subjectStyle } from "@/components/student/DemoBodies";

interface PracticeQuestion {
  id: string;
  question: string;
  options: string[];
  /** النسخة الرياضية لكل اختيار بنفس الترتيب؛ الفاضي معناه اعرض النص الخام. */
  options_latex?: string[];
  stage: string | null;
  year: number | null;
  /** أشكال السؤال كروابط موقّعة مؤقتة - الشكل جزء من السؤال، مش زينة. */
  figures?: { url: string }[];
  /** نص الفقرة/القطعة اللي السؤال بيشاور عليها. سؤال «من الفقرة الثانية»
   *  من غير الفقرة مستحيل، والنص ده جاي من جدول `passages`. */
  passage?: string | null;
}

interface Reveal {
  agreed: boolean;
  disputed: boolean;
  probable_answer: string | null;
  correct_index: number | null;
  explanation: string | null;
  dispute_note: string | null;
}

export default function MinistryPracticeClient({
  subjects,
}: {
  subjects: { subject: string; count: number }[];
}) {
  const [subject, setSubject] = useState(subjects[0]?.subject ?? "");
  const [questions, setQuestions] = useState<PracticeQuestion[] | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [busy, setBusy] = useState(false);
  const [selfMark, setSelfMark] = useState<"correct" | "wrong" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = questions?.[index] ?? null;

  async function load(chosen?: string) {
    setBusy(true);
    setError(null);
    setReveal(null);
    setSelfMark(null);
    setAnswer("");
    setIndex(0);
    try {
      const response = await fetch(`/api/student/ministry-practice?subject=${encodeURIComponent(chosen ?? subject)}`);
      const body = (await response.json().catch(() => null)) as { error?: string; questions?: PracticeQuestion[] } | null;
      if (!response.ok || !body?.questions) {
        setError(body?.error ?? "مقدرناش نجيب الأسئلة.");
        return;
      }
      if (body.questions.length === 0) {
        setError("أسئلة المادة دي جاري الإضافة. جرّب مادة تانية، أو ارجع لها بعد شوية.");
        return;
      }
      setQuestions(body.questions);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!current || answer.trim().length === 0) {
      setError("اكتب إجابتك الأول، وبعدها نشوف الإجابة.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/student/ministry-practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: current.id, answer_text: answer }),
      });
      const body = (await response.json().catch(() => null)) as (Reveal & { error?: string }) | null;
      if (!response.ok || !body) {
        setError(body?.error ?? "مقدرناش نسجّل إجابتك.");
        return;
      }
      setReveal({
        agreed: body.agreed,
        disputed: body.disputed,
        probable_answer: body.probable_answer,
        correct_index: body.correct_index ?? null,
        explanation: body.explanation ?? null,
        dispute_note: body.dispute_note,
      });
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function markWrong() {
    if (!current || selfMark) return;
    setBusy(true);
    try {
      const response = await fetch("/api/student/ministry-practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: current.id, self_mark: "wrong" }),
      });
      if (!response.ok) throw new Error("failed");
      setSelfMark("wrong");
    } catch {
      setError("مقدرناش نضيفها لأخطائك. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!questions) return;
    setReveal(null);
    setSelfMark(null);
    setAnswer("");
    setError(null);
    setIndex((value) => (value + 1 < questions.length ? value + 1 : 0));
  }

  return (
    <div className="grid" style={{ gap: "1rem" }}>
      <div className="grid g3">
        {subjects.map((item) => {
          const style = subjectStyle(item.subject);
          const active = subject === item.subject;
          return (
            <button
              key={item.subject}
              type="button"
              className="subject"
              aria-pressed={active}
              onClick={() => { setSubject(item.subject); void load(item.subject); }}
              style={{
                textAlign: "start",
                borderColor: active ? style.color : undefined,
                boxShadow: active ? `0 0 0 2px ${style.color}` : undefined,
              }}
            >
              <div className="top">
                <span className="sic" style={{ background: style.soft, color: style.color }}>
                  <SubjectGlyph name={item.subject} />
                </span>
                <span>
                  <b>{item.subject}</b>
                  <span className="small muted" style={{ display: "block" }}>
                    أسئلة وزارة رسمية · <span className="num">{toArabicDigits(item.count)}</span> سؤال
                  </span>
                </span>
              </div>
              <span className="pill violet" style={{ marginTop: ".6rem" }}>
                ابدأ التدريب <DemoIcon name="landmark" />
              </span>
            </button>
          );
        })}
      </div>
      <section className="card">
        <p className="card-sub">
          أسئلة امتحانات الوزارة الرسمية، بمفاتيح الإجابة الرسمية. بتكتب إجابتك، وبعدها تشوف إجابة
          نموذج الوزارة عشان تراجع نفسك. مفيش درجة هنا.
        </p>
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy || !subject}
          className="btn"
          style={{ marginTop: ".8rem" }}
        >
          {busy ? <DemoSpinner size={16} /> : <DemoIcon name="pen" size={16} />}
          ابدأ تدريب {subject}
        </button>
      </section>

      {error ? (
        <p role="alert" className="alert-warning">
          <DemoIcon name="alert" size={16} className="mt-1 shrink-0" />
          {error}
        </p>
      ) : null}

      {current ? (
        <div className="card">
          <div className="qbar">
            <span>
              سؤال {toArabicDigits(index + 1)} من {toArabicDigits(questions?.length ?? 0)}
            </span>
            <span>
              {current.stage ?? ""}
              {current.year ? ` — ${toArabicDigits(current.year)}` : ""}
            </span>
          </div>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={index + 1}
            aria-valuemin={1}
            aria-valuemax={questions?.length ?? 1}
            aria-label="تقدمك في التدريب"
          >
            <div
              
              style={{ width: `${questions?.length ? ((index + 1) / questions.length) * 100 : 0}%` }}
            />
          </div>
          {current.passage ? (
            <div className="explain" style={{ marginTop: "1rem" }}>
              <b>اقرأ النص، وبعدين جاوب:</b>
              <div className="mt-2 space-y-2 text-sm leading-8 text-ink-soft">
                {current.passage.split(/\n+/).filter((part) => part.trim()).map((part, partIndex) => (
                  <p key={partIndex}>{part.trim()}</p>
                ))}
              </div>
            </div>
          ) : null}
          <h2 style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.8, margin: "1rem 0 1.2rem", wordBreak: "break-word" }}>{current.question}</h2>
          {current.figures && current.figures.length > 0 ? (
            <div className="mt-3 space-y-2 text-center">
              {current.figures.map((figure, figureIndex) => (
                <img
                  key={figureIndex}
                  src={figure.url}
                  alt={`شكل السؤال ${toArabicDigits(index + 1)}`}
className="question-figure"
                />
              ))}
            </div>
          ) : null}
          {current.options.length > 0 ? (
            <div className="grid" style={{ gap: ".7rem" }}>
              {current.options.map((option, position) => (
                <div
                  key={position}
                  data-state={reveal && reveal.correct_index === position ? "correct" : undefined}
                  className={`opt${reveal && reveal.correct_index === position ? " right" : ""}`}
                  style={{ display: "flex" }}
                >
                  <span className="letter" aria-hidden="true">{["أ", "ب", "ج", "د", "هـ", "و"][position] ?? position + 1}</span>
                  <span className="min-w-0">
                  {(() => {
                    const latex = current.options_latex?.[position];
                    return typeof latex === "string" && latex.trim()
                      ? <MathText text={latex} />
                      : option;
                  })()}
                  </span>
                  {reveal && reveal.correct_index === position ? (
                    <span className="ms-2 whitespace-nowrap text-xs font-bold">(الإجابة الصحيحة)</span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          <label className="mt-4 block text-sm font-bold text-ink" htmlFor="practice-answer">
            إجابتك
          </label>
          <textarea
            id="practice-answer"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            rows={5}
            disabled={Boolean(reveal)}
            placeholder="اكتب الحل بخطواته زي ما هتكتبه في الورقة."
            className="input mt-2 min-h-36 leading-8"
          />

          {reveal ? (
            <div className="explanation mt-4">
              {reveal.probable_answer ? (
                <p className="leading-8">
                  <span className="font-extrabold">الإجابة: </span>
                  {reveal.probable_answer}
                </p>
              ) : (
                <p className="leading-8">مفيش إجابة متاحة للسؤال ده.</p>
              )}
              {reveal.disputed ? (
                <p className="mt-2 flex items-start gap-2 leading-8 warn-text">
                  <DemoIcon name="alert" size={16} className="mt-1.5 shrink-0" />
                  <span>
                    إجابة السؤال ده عليها خلاف، والسؤال محتاج مراجعة مدرس قبل ما تعتمد على الإجابة اللي فوق.
                    {/* ملاحظة الخلاف الخام بتفضل في صف السؤال للمدرس، مش بتتعرض للطالب. */}
                  </span>
                </p>
              ) : null}
              {reveal.explanation ? (
                <div className="mt-3">
                  <p className="font-extrabold">الشرح</p>
                  <p className="leading-8">{reveal.explanation}</p>
                </div>
              ) : null}
              {selfMark === "wrong" ? (
                <p className="mt-3 font-bold text-[var(--d-rose)]">اتضافت لقائمة أخطائك وهترجع لك في المراجعة.</p>
              ) : selfMark === "correct" ? (
                <p className="mt-3 font-bold text-[var(--d-green)]">تمام، كمّل على اللي بعده.</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn line px-4" disabled={busy} onClick={() => setSelfMark("correct")}>
                    جاوبت صح
                  </button>
                  <button type="button" className="btn px-4" disabled={busy} onClick={() => void markWrong()}>
                    غلطت فيها — ضيفها لأخطائي
                  </button>
                </div>
              )}
              {reveal.disputed ? null : reveal.agreed ? (
                <p className="mt-2 flex items-start gap-2 leading-8 text-[var(--d-green)]">
                  <DemoIcon name="check-circle" size={16} className="mt-1.5 shrink-0" />
                  <span>موديلين من عيلتين مختلفتين اتفقوا على الإجابة دي.</span>
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            {reveal ? (
              <button
                type="button"
                onClick={next}
                className="btn px-4"
              >
                السؤال اللي بعده
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={busy}
                className="btn px-4"
              >
                {busy ? <DemoSpinner size={16} /> : null}
                سجّل إجابتي وشوف الإجابة
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
