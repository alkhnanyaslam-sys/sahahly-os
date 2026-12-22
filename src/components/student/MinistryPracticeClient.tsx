"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, PenLine, TriangleAlert } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";
import { MathText } from "@/lib/latex";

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
  answer_is_derived?: boolean;
  probable_answer: string | null;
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
  const [error, setError] = useState<string | null>(null);

  const current = questions?.[index] ?? null;

  async function load() {
    setBusy(true);
    setError(null);
    setReveal(null);
    setAnswer("");
    setIndex(0);
    try {
      const response = await fetch(`/api/student/ministry-practice?subject=${encodeURIComponent(subject)}`);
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
      setError("اكتب إجابتك الأول، وبعدها نشوف الإجابة المرجّحة.");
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
        answer_is_derived: body.answer_is_derived,
        probable_answer: body.probable_answer,
        dispute_note: body.dispute_note,
      });
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!questions) return;
    setReveal(null);
    setAnswer("");
    setError(null);
    setIndex((value) => (value + 1 < questions.length ? value + 1 : 0));
  }

  return (
    <div className="space-y-4">
      <div className="rounded-panel border border-line bg-surface p-4">
        <label className="block text-sm font-bold text-ink" htmlFor="practice-subject">
          المادة
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            id="practice-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="min-w-[12rem] rounded-control border border-line bg-white px-3 py-2 text-sm font-semibold text-ink"
          >
            {subjects.map((item) => (
              <option key={item.subject} value={item.subject}>
                {item.subject}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            disabled={busy || !subject}
            className="inline-flex items-center gap-2 rounded-control bg-sky-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <PenLine size={16} />}
            ابدأ التدريب
          </button>
        </div>
        <p className="mt-3 text-caption leading-7 text-ink-muted">
          أسئلة امتحانات الوزارة الرسمية، بمفاتيح الإجابة الرسمية. بتكتب إجابتك، وبعدها تشوف إجابة
          نموذج الوزارة عشان تراجع نفسك. مفيش درجة هنا.
        </p>
      </div>

      {error ? (
        <p className="flex items-start gap-2 rounded-panel border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          <TriangleAlert size={16} className="mt-1 shrink-0" />
          {error}
        </p>
      ) : null}

      {current ? (
        <div className="rounded-panel border border-line bg-surface p-5">
          <div className="flex items-center justify-between text-caption text-ink-muted">
            <span>
              سؤال {toArabicDigits(index + 1)} من {toArabicDigits(questions?.length ?? 0)}
            </span>
            <span>
              {current.stage ?? ""}
              {current.year ? ` — ${toArabicDigits(current.year)}` : ""}
            </span>
          </div>
          {current.passage ? (
            <div className="mt-3 rounded-control border border-line bg-surface-muted p-4">
              <p className="text-caption font-bold text-ink-muted">اقرأ النص، وبعدين جاوب:</p>
              <div className="mt-2 space-y-2 text-sm leading-8 text-ink-soft">
                {current.passage.split(/\n+/).filter((part) => part.trim()).map((part, partIndex) => (
                  <p key={partIndex}>{part.trim()}</p>
                ))}
              </div>
            </div>
          ) : null}
          <p className="mt-3 text-base font-bold leading-9 text-ink">{current.question}</p>
          {current.figures && current.figures.length > 0 ? (
            <div className="mt-3 space-y-2">
              {current.figures.map((figure, figureIndex) => (
                <img
                  key={figureIndex}
                  src={figure.url}
                  alt={`شكل السؤال ${toArabicDigits(index + 1)}`}
                  className="w-full rounded-control border border-line bg-white"
                  style={{ objectFit: "contain" }}
                />
              ))}
            </div>
          ) : null}
          {current.options.length > 0 ? (
            <ol className="mt-3 space-y-1 text-sm leading-8 text-ink-soft">
              {current.options.map((option, position) => (
                <li key={position}>
                  <span className="font-bold text-ink-muted">{toArabicDigits(position + 1)}. </span>
                  {(() => {
                    const latex = current.options_latex?.[position];
                    return typeof latex === "string" && latex.trim()
                      ? <MathText text={latex} />
                      : option;
                  })()}
                </li>
              ))}
            </ol>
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
            className="mt-2 w-full rounded-control border border-line bg-white px-3 py-2 text-sm leading-8 text-ink disabled:bg-slate-100 disabled:text-slate-700"
          />

          {reveal ? (
            <div className="mt-4 rounded-control border border-line bg-slate-50 p-4 text-slate-900">
              {reveal.probable_answer ? (
                <>
                  <p className="text-sm leading-8 text-slate-900">
                    <span className="font-extrabold">الإجابة المرجّحة: </span>
                    {reveal.probable_answer}
                  </p>
                  {reveal.answer_is_derived === true ? (
                    <p className="mt-2 rounded-control border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
                      إجابة مشتقة — مش مفتاح رسمي. اتحسبت بالاستدلال، ومراجعتها بشرية لسه مطلوبة.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-sm leading-8 text-slate-900">مفيش إجابة مرجّحة متاحة للسؤال ده.</p>
              )}
              {reveal.disputed ? (
                <p className="mt-2 flex items-start gap-2 text-sm leading-8 text-amber-900">
                  <TriangleAlert size={16} className="mt-1.5 shrink-0" />
                  <span>
                    إجابة السؤال ده عليها خلاف، والسؤال محتاج مراجعة مدرس قبل ما تعتمد على الإجابة اللي فوق.
                    {/* ملاحظة الخلاف الخام بتفضل في صف السؤال للمدرس، مش بتتعرض للطالب. */}
                  </span>
                </p>
              ) : reveal.agreed ? (
                <p className="mt-2 flex items-start gap-2 text-sm leading-8 text-emerald-800">
                  <CheckCircle2 size={16} className="mt-1.5 shrink-0" />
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
                className="rounded-control bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-700"
              >
                السؤال اللي بعده
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-control bg-sky-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : null}
                سجّل إجابتي وشوف الإجابة المرجّحة
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
