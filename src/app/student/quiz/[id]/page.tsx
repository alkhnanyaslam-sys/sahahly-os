"use client";

import { countPhrase, QUESTIONS } from "@/lib/arabic-count";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn, formatPercentAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { isolateNotation } from "@/lib/text-dir";
import ShareAchievement from "@/components/student/ShareAchievement";
import { ResultRing } from "@/components/student/DemoBodies";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";
import ModalPortal from "@/components/ModalPortal";

interface Question {
  id: number;
  format?: string;
  question: string;
  options: string[];
  /** النص اللي السؤال بيتقرأ منه. null = السؤال مش بيشاور على قطعة. */
  passage?: string | null;
  /** أشكال السؤال: روابط موقّعة وقت الفتح، مش مسارات. */
  figures?: { url: string; path?: string }[];
  /** السؤال بيعلن شكل ومفيش رابط اتوقّع له. */
  figure_unavailable?: boolean;
}

interface ReviewItem {
  id: number;
  format?: string;
  chosen: number | null;
  written?: string | null;
  correct_index: number | null;
  is_correct: boolean | null;
  explanation: string;
  /** من كتب الشرح: الكتاب ولا المنصة. بيوصل من المفتاح. */
  explanation_source?: string | null;
  /** كل الخيارات اللي بتتحسب صح. صف من غيرها = correct_index لوحده. */
  accepted_indices?: number[] | null;
  model_answer?: string;
  scoring_points?: string[];
  answer_status?: string | null;
  answer_badge?: string | null;
  answer_note?: string | null;
  figures?: { url: string }[];
  figure_unavailable?: boolean;
}

interface Result {
  late: boolean;
  score: number;
  total: number;
  mcq_total?: number;
  mcq_marks?: number;
  review: ReviewItem[];
}

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي"];

/**
 * النص المقروء اللي السؤال بيتقرأ منه.
 *
 * قبل كده الكويز ما كانش بيعرضه خالص: الطالب كان بياخد «حسب النص السابق»
 * ومفيش نص قدامه، والإجابة بتتحسب عليه. النص بيتطبع في صندوق مقفول الطول
 * عشان السؤال والاختيارات يفضلوا في الشاشة، والنص الإنجليزي بيتعرض من
 * الشمال لليمين جوه صفحة عربية.
 */
function PassageBlock({ text, open }: { text: string; open?: boolean }) {
  return (
    <details open={open} className="mt-3 rounded-card border border-line bg-surface-muted p-3 sm:p-4">
      <summary className="tap cursor-pointer text-sm font-bold text-ink">النص المقروء</summary>
      <div
        dir="ltr"
        className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-control bg-surface px-3 py-2 text-left text-sm leading-8 text-ink-soft"
      >
        {text}
      </div>
    </details>
  );
}

/**
 * شكل السؤال: مقصوص من صفحة المصدر، في bucket خاص، والرابط بيتوقّع وقت الفتح.
 *
 * بيتعرض بعرض الصندوق وبحجمه، مش متصغّر: تصغير الرسم بيلغي الأرقام والمحاور
 * اللي السؤال بيسأل عنها. ولما المسار ما يتوقّعش (الملف اتشال من المخزن)،
 * السؤال بيقول إن شكله مش متاح بدل ما يسأل الطالب عن رسم هو مش شايفه - ده نفس
 * العيب اللي البوابة بتوقف عشانه، وهنا الطالب لوحده.
 */
function FigureBlock({
  figures,
  unavailable,
}: {
  figures?: { url: string; path?: string }[];
  unavailable?: boolean;
}) {
  if (figures && figures.length > 0) {
    return (
      <div className="mt-3 space-y-2">
        {figures.map((figure, index) => {
          // العارض بياخد المسار ويوقّعه من جديد، فيفتح الصورة بعرضها الطبيعي.
          const href = figure.path
            ? `/figure-viewer?path=${encodeURIComponent(figure.path)}`
            : figure.url;
          return (
            <a
              key={`${index}-${figure.url.slice(-24)}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center"
            >
              <img
                src={figure.url}
                alt="شكل السؤال"
                className="question-figure"
              />
            </a>
          );
        })}
      </div>
    );
  }
  if (unavailable) {
    return (
      <p role="alert" className="alert-warning mt-3">
        شكل السؤال مش متاح دلوقتي. بلّغ المدرس عن السؤال ده.
      </p>
    );
  }
  return null;
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${toArabicDigits(String(m).padStart(2, "0"))}:${toArabicDigits(String(s).padStart(2, "0"))}`;
}

export default function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const storageKey = `quiz-answers-${id}`;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [subject, setSubject] = useState("");
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [index, setIndex] = useState(0);
  // null = كويز من غير وقت. الصفر مش «من غير وقت»، الصفر معناه «الوقت خلص»،
  // والفرق ده هو اللي كان بيسلّم كويز «من غير وقت» في نفس اللحظة اللي بيتفتح فيها.
  const [remaining, setRemaining] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [hit, setHit] = useState<Record<string, number[]>>({});
  const [savedMarks, setSavedMarks] = useState<Record<string, boolean>>({});
  const [flaggedMarks, setFlaggedMarks] = useState<Record<string, boolean>>({});

  // تأكيد التسليم مودال من تصميم المنصة، مش window.confirm:
  // متصفحات التطبيقات (فيسبوك/انستجرام) بتقفل نافذة المتصفح دي،
  // والطالب كان بيفضل عالق على آخر سؤال وإجاباته مش بتتسلّم.
  const [confirmOpen, setConfirmOpen] = useState(false);
  // تقرير خلط الكويز الفعلي (٢٥٪ صور بقدر التوفر + توزيع المستوى)
  // بييجي من رد إنشاء الكويز وبيتعرض فوق الأسئلة زي ما هو.
  const [mixNote, setMixNote] = useState<string | null>(null);
  useEffect(() => {
    try {
      setMixNote(sessionStorage.getItem(`quiz-mix-${id}`));
    } catch { /* التخزين مش متاح */ }
  }, [id]);
  const [missingCount, setMissingCount] = useState(0);

  const endAtRef = useRef<number | null>(null);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/student/quiz/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start" }),
        });
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
          status?: string;
          questions?: Question[];
          remaining_ms?: number;
          subject?: string;
        };
        if (cancelled) return;

        if (!response.ok || !body.questions) {
          setError(
            body.status === "submitted" || body.status === "expired"
              ? "الكويز ده اتسلّم قبل كده."
              : body.error ?? "مقدرناش نفتح الكويز."
          );
          return;
        }

        setQuestions(body.questions);
        setSubject(body.subject ?? "");
        // السيرفر بيبعت null لما الكويز مالوش سقف زمني. أي رقم غير null هو وقت.
        endAtRef.current =
          typeof body.remaining_ms === "number" ? Date.now() + body.remaining_ms : null;
        setRemaining(endAtRef.current === null ? null : body.remaining_ms ?? 0);

        try {
          const saved = window.localStorage.getItem(storageKey);
          if (saved) setAnswers(JSON.parse(saved) as Record<string, number | string>);
        } catch {
          // التخزين المحلي غير متاح؛ نتجاهله.
        }
      } catch {
        if (!cancelled) setError("مفيش اتصال.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, storageKey]);

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/student/quiz/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", answers: answersRef.current }),
      });
      const body = (await response.json().catch(() => ({}))) as Result & {
        error?: string;
      };
      if (!response.ok) {
        submittedRef.current = false;
        setError(body.error ?? "مقدرناش نسلّم الكويز.");
        setSubmitting(false);
        return;
      }
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // لا شيء.
      }
      setResult(body);
    } catch {
      submittedRef.current = false;
      setError("مفيش اتصال. جرّب تسلّم تاني.");
    } finally {
      setSubmitting(false);
    }
  }, [id, storageKey]);

  // العدّاد
  useEffect(() => {
    if (loading || result || error || questions.length === 0) return;
    // مفيش سقف زمني: مفيش عدّاد ومفيش تسليم تلقائي. قبل كده كان endAtRef = 0،
    // فالأول تِك بيحسب left سالب ويسلّم الكويز فاضي والطالب واقف مكانه.
    const endAt = endAtRef.current;
    if (endAt === null) return;
    const timer = window.setInterval(() => {
      const left = endAt - Date.now();
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(timer);
        void submit();
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [loading, result, error, questions.length, submit]);

  function choose(questionId: number, optionIndex: number) {
    setAnswers((prev) => {
      const next = { ...prev, [String(questionId)]: optionIndex };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // لا شيء.
      }
      return next;
    });
  }

  function writeAnswer(questionId: number, text: string) {
    setAnswers((prev) => {
      const next = { ...prev, [String(questionId)]: text };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // لا شيء.
      }
      return next;
    });
  }

  function togglePoint(questionId: number, pointIndex: number) {
    const key = String(questionId);
    setHit((prev) => {
      const current = prev[key] ?? [];
      const next = current.includes(pointIndex)
        ? current.filter((i) => i !== pointIndex)
        : [...current, pointIndex];
      return { ...prev, [key]: next };
    });
  }

  async function saveSelfMark(questionId: number, total: number, flagged = false) {
    const key = String(questionId);
    const hitPoints = hit[key] ?? [];
    const missed = Array.from({ length: total }, (_, i) => i).filter((i) => !hitPoints.includes(i));
    try {
      const res = await fetch(`/api/student/quiz/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "self-mark", question_id: questionId, missed, flagged }),
      });
      if (res.ok) {
        if (flagged) setFlaggedMarks((prev) => ({ ...prev, [key]: true }));
        else setSavedMarks((prev) => ({ ...prev, [key]: true }));
      }
    } catch {
      // الزر بيفضل زي ما هو لو فشل، فالطالب يعيد المحاولة.
    }
  }

  const answered = useMemo(
    () =>
      questions.filter((question) => {
        const value = answers[String(question.id)];
        return typeof value === "number" || (typeof value === "string" && value.trim().length > 0);
      }).length,
    [answers, questions]
  );

  if (loading) {
    return (
      <main style={{ maxWidth: 820, margin: "0 auto" }} aria-busy="true" aria-live="polite">
        <div className="card">
          <div className="skeleton" style={{ height: 16, width: 128 }} />
          <div className="skeleton" style={{ height: 24, marginTop: "1rem" }} />
          <div className="skeleton" style={{ height: 24, width: "66%", marginTop: ".5rem" }} />
          <div className="grid" style={{ gap: ".6rem", marginTop: "1.2rem" }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton" style={{ height: 56 }} />
            ))}
          </div>
        </div>
        <span className="sr-only">بيفتح الكويز…</span>
      </main>
    );
  }

  if (error && !result) {
    return (
      <main style={{ maxWidth: 820, margin: "0 auto", textAlign: "center", paddingTop: "2rem" }}>
        <p role="alert" className="alert-error justify-center text-start">
          <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
        <Link href="/student/today" className="btn" style={{ marginTop: "1.2rem", textDecoration: "none" }}>
          العودة للوحة
        </Link>
      </main>
    );
  }

  if (result) {
    // النسبة على درجات الاختيارات بس: الأسئلة المكتوبة الطالب بيقيّمها
    // بنفسه، ودخولها في المقام كان بينقّص نسبته على حاجة ما اتصححتش.
    const mcqMarks = result.mcq_marks ?? result.mcq_total ?? result.total;
    const percent = Math.round((result.score / Math.max(1, mcqMarks)) * 100);
    return (
      <main style={{ maxWidth: 820, margin: "0 auto" }}>
        <div className="page-head">
          <div>
            <h1>نتيجة الاختبار <DemoIcon name="flag" /></h1>
            <p>{subject}{result.late ? " (الوقت خلص)" : ""}</p>
          </div>
        </div>
        <motion.section
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="card"
          style={{ maxWidth: 820, margin: "0 auto", textAlign: "center" }}
        >
          <div style={{ display: "flex", justifyContent: "center" }}>
            <ResultRing percent={percent} />
          </div>
          <h2 style={{ fontSize: "1.4rem", fontWeight: 800, marginTop: ".8rem" }}>
            {percent >= 80
              ? "ممتاز! إنت ماشي زي الصاروخ"
              : percent >= 50
                ? "كويس جدًا! شوية مراجعة وهتبقى في القمة"
                : "بداية كويسة — راجع الأخطاء وحاول تاني، هتفرق"}
          </h2>
          <p className="muted">
            جاوبت صح على <b className="num">{toArabicDigits(result.score)}</b> من{" "}
            <b className="num">{toArabicDigits(mcqMarks)}</b>
            {result.total > mcqMarks
              ? ` · و${countPhrase(questions.filter((question) => question.format && question.format !== "mcq").length, QUESTIONS)} مكتوب تقيّمه بنفسك`
              : ""}
          </p>
          <div style={{ display: "flex", gap: ".7rem", justifyContent: "center", flexWrap: "wrap", marginTop: "1.3rem" }}>
            <Link href="/student/bank" className="btn teal" style={{ textDecoration: "none" }}>
              ↻ اختبار جديد
            </Link>
            <Link href="/student/mistakes" className="btn line" style={{ textDecoration: "none" }}>
              <DemoIcon name="target" /> راجع أخطائك
            </Link>
            <Link href="/student/today" className="btn line" style={{ textDecoration: "none" }}>
              ارجع للنهاردة
            </Link>
            <ShareAchievement text={`جبت ${formatPercentAr(percent)} في كويز ${subject} على نظملي (${toArabicDigits(result.score)} من ${toArabicDigits(mcqMarks)}). كمّل رحلتك إنت كمان!`} />
          </div>
        </motion.section>

        <div className="sec-title" style={{ maxWidth: 820, marginInline: "auto" }}><h2>مراجعة الإجابات</h2></div>
        <div className="grid" style={{ gap: ".8rem", maxWidth: 820, margin: "0 auto" }}>
          {questions.map((q, i) => {
            const r = result.review.find((x) => x.id === q.id);
            if (!r) return null;
            // «نموذج الإجابة» معناها إن الوزارة طبعتها. أي إجابة تانية (مشتقة،
            // أو من كتاب خارجي) بتتسمّى «الإجابة المرجّحة»، لأن الاسم الغلط
            // بيدّي ورقة مش بتاعتنا سلطة مش بتاعتها.
            //
            // والحالة لوحدها مش دليل: صفوف كتير في البنك حالتها official ومصدرها
            // ناشر تجاري، والاسم ده كان بيتقال عليها. القرار بيتاخد من الحالة
            // والمصدر مع بعض، بنفس الدالة اللي ورقة المدرس بتستخدمها.
            // الوسم جاي من السيرفر جاهز، والواجهة مابتشوفش اسم الكتاب.
            const officialAnswer = r.answer_badge === "إجابة رسمية من الوزارة";
            const answerLabel = officialAnswer ? "نموذج الإجابة" : "الإجابة المرجّحة";
            // مفيش نقاط تصحيح مسجّلة = مفيش تقييم ذاتي. من غير الشرط ده الطالب
            // بيشوف عنوان «علّم النقاط» وتحته لستة فاضية وزر بيحفظ صفر.
            const hasPoints = (r.scoring_points ?? []).length > 0;
            return (
              <motion.section
                key={q.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.04, 0.4) }}
                className="card"
              >
                <div className="flex items-start gap-2.5">
                  {r.format && r.format !== "mcq" ? (
                    <DemoIcon name="doc" size={20} className="mt-1 shrink-0 text-ink-muted" />
                  ) : r.is_correct ? (
                    <DemoIcon name="check-circle" size={20} className="mt-1 shrink-0 text-[var(--d-green)]" />
                  ) : (
                    <DemoIcon name="x-circle" size={20} className="mt-1 shrink-0 text-[var(--d-rose)]" />
                  )}
                  <p style={{ fontWeight: 600, wordBreak: "break-word" }}>
                    <span className="text-ink-muted">{toArabicDigits(i + 1)}. </span>
                    {isolateNotation(q.question)}
                  </p>
                </div>
                {q.passage ? <PassageBlock text={q.passage} /> : null}
                <FigureBlock
                  figures={r.figures ?? q.figures}
                  unavailable={r.figure_unavailable ?? q.figure_unavailable}
                />
                {r.format && r.format !== "mcq" ? (
                  <div className="mt-3">
                    <p className="text-xs font-bold text-ink-muted">إجابتك</p>
                    <p className="mt-1 whitespace-pre-wrap rounded-card border border-line px-4 py-3 text-sm leading-8 text-ink-soft">
                      {r.written && r.written.trim() ? r.written : "ما كتبتش إجابة."}
                    </p>

                    <p className="mt-4 text-sm font-bold text-ink">{answerLabel}</p>
                    <p
                      className={`explanation mt-1 whitespace-pre-wrap ${bidi(r.model_answer).align}`}
                      dir={bidi(r.model_answer).dir}
                    >
                      {r.model_answer}
                    </p>

{hasPoints ? (
                    <>
                    <p className="mt-3 text-xs font-bold text-ink">
                      علّم النقاط اللي إجابتك غطتها، نقطة نقطة
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {(r.scoring_points ?? []).map((point, pi) => {
                        const checked = (hit[String(q.id)] ?? []).includes(pi);
                        return (
                          <li key={pi}>
                            <button
                              type="button"
                              onClick={() => togglePoint(q.id, pi)}
                              aria-pressed={checked}
                              data-state={checked ? "correct" : undefined}
                              className={cn(
                                "option",
                                checked ? "font-semibold" : ""
                              )}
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
                    <button
                      type="button"
                      onClick={() => void saveSelfMark(q.id, (r.scoring_points ?? []).length)}
                      className="btn mt-3 w-full"
                    >
                      {savedMarks[String(q.id)] ? "تقييمك اتحفظ" : "احفظ تقييمي"}
                    </button>
                    </>
                  ) : null}
                    <button
                      type="button"
                      onClick={() => void saveSelfMark(q.id, (r.scoring_points ?? []).length, true)}
                      disabled={flaggedMarks[String(q.id)]}
                      className="tap mt-1 gap-1.5 text-xs font-semibold text-ink-muted hover:text-[var(--d-rose)]"
                    >
                      <DemoIcon name="flag" size={13} />
                      {flaggedMarks[String(q.id)]
                        ? "وصلنا البلاغ"
                        : officialAnswer
                          ? "الإجابة النموذجية فيها خطأ؟"
                          : "الإجابة المرجّحة فيها خطأ؟"}
                    </button>
                  </div>
                ) : (
                <ul className="mt-4 space-y-2.5">
                  {q.options.map((opt, oi) => {
                    // الخيار بيتحسب صح لو هو في المجموعة المقبولة. الاختيار
                    // التوأم بيتعلّم صح، مش غلط - ده نفس الغلط اللي بيخسّر
                    // الطالب درجة وهو صح.
                    const accepted = Array.isArray(r.accepted_indices) && r.accepted_indices.length >= 2
                      ? r.accepted_indices
                      : r.correct_index === null ? [] : [r.correct_index];
                    const isAccepted = accepted.includes(oi);
                    const isChosen = oi === r.chosen;
                    return (
                    <li
                      key={oi}
                      data-state={isAccepted ? "correct" : isChosen ? "wrong" : undefined}
                      className={`opt${isAccepted ? " right" : isChosen ? " wrong" : ""}`} style={{ display: "flex", textAlign: "start" }}
                    >
                      <span className="letter" aria-hidden="true">{LETTERS[oi]}</span>
                      <span style={{ wordBreak: "break-word" }} className={bidi(opt).align} dir={bidi(opt).dir}>{opt}</span>
                      {/* اللون لوحده مش كفاية: مابيتقراش للي مابيفرّقش بين
                          الأحمر والأخضر، ومابيتطبعش خالص. الكلمة جنب الاختيار
                          بتقول نفس الحاجة من غير لون. */}
                      {isAccepted && isChosen ? (
                        <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك — صح)</span>
                      ) : isAccepted ? (
                        <span className="ms-2 whitespace-nowrap text-xs font-bold">(الإجابة الصحيحة)</span>
                      ) : isChosen ? (
                        <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك)</span>
                      ) : null}
                    </li>
                    );
                  })}
                </ul>
                )}
                {/* الوسم على الاختيار من متعدد كمان، مش على المقالي بس: الطالب
                    لازم يعرف الإجابة اللي قدامه دي مفتاح وزارة ولا إجابة مشتقة
                    قبل ما يبني عليها مذاكرة. الدالة بتحسب الوسم لكل إجابة أصلاً،
                    وكان بيتحسب ويتشال في الفرع ده بالذات. */}
                {r.answer_badge ? (
                  <p className="mt-3 text-xs leading-6 text-ink-muted">
                    <span className="pill grey">{r.answer_badge}</span>
                    {r.answer_note ? <span className="text-ink-muted"> — {r.answer_note}</span> : null}
                  </p>
                ) : null}
                {r.chosen === null && (!r.format || r.format === "mcq") ? (
                  <p className="mt-2 text-xs font-semibold warn-text">ما جاوبتش على السؤال ده.</p>
                ) : null}
                {r.explanation ? (
                  <div className="explanation mt-4">
                    <p className="mb-1 font-bold text-ink">الشرح</p>
                    <p>{isolateNotation(r.explanation)}</p>
                    {/* الطالب لازم يعرف الشرح ده كلام الكتاب ولا كلامنا. الفرق
                        مش تفصيلة: الكتاب حجة، وإحنا بنشرح. */}
                    <p className="mt-1 text-xs text-ink-muted">
                      {r.explanation_source === "printed_explanation"
                        ? "شرح الكتاب"
                        : r.explanation_source === "ai_explanation"
                          ? "شرح من إعداد المنصة"
                          : null}
                    </p>
                  </div>
                ) : null}
              </motion.section>
            );
          })}
        </div>
      </main>
    );
  }

  const q = questions[index];
  if (!q) return null;
  const urgent = typeof remaining === "number" && remaining < 60_000;
  const progress = ((index + 1) / questions.length) * 100;

  return (
    <main className="content-print-guard" style={{ maxWidth: 820, margin: "0 auto" }}>
      <div className="back-bar">
        <Link href="/student/bank" className="back-link" style={{ textDecoration: "none" }}>
          رجوع لبنك الأسئلة
        </Link>
      </div>
      <div className="page-head">
        <div>
          <h1>اختبار {subject}</h1>
          <p>أجبت عن {toArabicDigits(answered)} من {toArabicDigits(questions.length)} • الشرح والنتيجة بعد التسليم</p>
        </div>
        <div className="sp">
          <span className={`pill ${urgent ? "rose" : "amber"} num`} role="timer" aria-label="الوقت الباقي">
            <DemoIcon name="clock" size={16} /> {remaining === null ? "من غير وقت" : formatClock(remaining)}
          </span>
        </div>
      </div>
      <section className="card" style={{ maxWidth: 820, margin: "0 auto" }}>
        <div className="qbar">
          <b className="num">سؤال {toArabicDigits(index + 1)} من {toArabicDigits(questions.length)}</b>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={index + 1}
            aria-valuemin={1}
            aria-valuemax={questions.length}
            aria-label="تقدمك في الأسئلة"
          >
            <i style={{ width: `${progress}%` }} />
          </div>
          {remaining !== null ? (
            <span className={`pill ${urgent ? "rose" : "amber"} num`}>
              <DemoIcon name="clock" size={14} /> {formatClock(remaining)}
            </span>
          ) : null}
        </div>
        <p className="small muted" style={{ marginBottom: ".6rem" }}>
          <span className="pill amber">وضع الامتحان — مفيش شرح أثناء الحل</span>{" "}
          <span className="pill grey">{subject}</span>
        </p>
        {mixNote ? (
          <p className="small muted" style={{ marginBottom: ".6rem" }} role="note">
            {mixNote}
          </p>
        ) : null}
      <AnimatePresence mode="wait">
        <motion.section
          key={q.id}
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.2 }}
        >
          {q.passage ? <PassageBlock text={q.passage} open /> : null}
          <h2 style={{ fontSize: "1.3rem", fontWeight: 700, lineHeight: 1.8, marginBottom: "1.2rem", wordBreak: "break-word" }} className={bidi(q.question).align} dir={bidi(q.question).dir}>
            {q.question}
          </h2>
          <FigureBlock figures={q.figures} unavailable={q.figure_unavailable} />
          {q.format && q.format !== "mcq" ? (
            <div>
              <p className="small" style={{ fontWeight: 600 }}>
                سؤال مكتوب — اكتب إجابتك، وبعد التسليم هتشوف الإجابة المرجّحة وتقيّم نفسك بنقاطه.
              </p>
              <textarea
                value={typeof answers[String(q.id)] === "string" ? (answers[String(q.id)] as string) : ""}
                onChange={(event) => writeAnswer(q.id, event.target.value)}
                rows={7}
                placeholder="اكتب إجابتك هنا..."
                className="input" style={{ marginTop: ".5rem", minHeight: 160, resize: "vertical", lineHeight: 2 }}
              />
            </div>
          ) : (
          <div className="grid" style={{ gap: ".7rem" }}>
            {q.options.map((opt, oi) => {
              const selected = answers[String(q.id)] === oi;
              return (
                <motion.button
                  key={oi}
                  type="button"
                  dir={bidi(opt).dir}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => choose(q.id, oi)}
                  aria-pressed={selected}
                  data-state={selected ? "selected" : undefined}
                  className={`opt${selected ? " sel" : ""}`} style={{ display: "flex", textAlign: "start" }}
                >
                  <span className="letter" aria-hidden="true">
                    {LETTERS[oi]}
                  </span>
                  <span style={{ wordBreak: "break-word" }} className={bidi(opt).align} dir={bidi(opt).dir}>{opt}</span>
                </motion.button>
              );
            })}
          </div>
          )}
        </motion.section>
      </AnimatePresence>
      </section>

      <div style={{ marginTop: "1rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: ".5rem" }}>
        <button
          type="button"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          className="btn line px-4"
        >
          <DemoIcon name="chevron-right" size={16} />
          السابق
        </button>

        {index < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="btn px-5"
          >
            التالي
            <DemoIcon name="chevron-left" size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const missing = questions.length - answered;
              if (missing > 0) {
                setMissingCount(missing);
                setConfirmOpen(true);
                return;
              }
              void submit();
            }}
            disabled={submitting}
            className="btn px-5"
          >
            {submitting ? (
              <DemoSpinner size={16} />
            ) : (
              <DemoIcon name="check-circle" size={16} />
            )}
            تسليم الكويز
          </button>
        )}
      </div>

      <div style={{ marginTop: "1.2rem", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: ".4rem" }} aria-label="روح لأي سؤال">
        {questions.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setIndex(i)}
            aria-current={i === index ? "page" : undefined}
            aria-label={`السؤال ${i + 1}`}
            className={`chip${i === index ? " on" : ""}`}
            style={answers[String(item.id)] !== undefined && i !== index ? { background: "var(--d-teal-soft)", color: "var(--d-teal-d)" } : undefined}
          >
            {toArabicDigits(i + 1)}
          </button>
        ))}
      </div>

      {confirmOpen ? (
        <ModalPortal scopeClass="student-exact" onClose={() => setConfirmOpen(false)}>
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
        >
          <div className="modal" style={{ maxWidth: 420 }}>
            <h2 id="submit-confirm-title">
              تسليم الكويز؟
            </h2>
            <p className="card-sub" style={{ marginTop: ".5rem" }}>
              ما جاوبتش على {countPhrase(missingCount, QUESTIONS)}. الإجابات اللي حليتها هتتسلّم زي
              ما هي، والباقي هيتحسب غلط.
            </p>
            <div className="grid" style={{ gap: ".5rem", marginTop: "1.2rem" }}>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  void submit();
                }}
                className="btn block"
              >
                <DemoIcon name="check-circle" size={16} />
                سلّم زي ما هو
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="btn line block"
              >
                رجوع أحلّ الباقي
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </main>
  );
    }
