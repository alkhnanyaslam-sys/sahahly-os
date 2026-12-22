"use client";

import { countPhrase, QUESTIONS } from "@/lib/arabic-count";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Flag,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  XCircle,
} from "lucide-react";
import { cn, formatPercentAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { isolateNotation } from "@/lib/text-dir";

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
  review: ReviewItem[];
}

const LETTERS = ["أ", "ب", "ج", "د"];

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
    <details open={open} className="mt-3 rounded-xl border border-line bg-surface-muted p-3">
      <summary className="cursor-pointer text-xs font-bold text-sky-800">النص المقروء</summary>
      <div
        dir="ltr"
        className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-left text-sm leading-7 text-ink-soft"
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
              className="block"
            >
              <img
                src={figure.url}
                alt="شكل السؤال"
                className="max-h-[70vh] w-full rounded-control border border-line bg-white object-contain"
                style={{ objectFit: "contain" }}
              />
            </a>
          );
        })}
      </div>
    );
  }
  if (unavailable) {
    return (
      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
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
    () => Object.keys(answers).filter((key) => !key.includes(":")).length,
    [answers]
  );

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center gap-2 text-ink-muted">
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        بيفتح الكويز...
      </main>
    );
  }

  if (error && !result) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 text-center">
        <p
          role="alert"
          className="flex items-start justify-center gap-2 rounded-lg border border-danger-100 bg-danger-50 px-4 py-3 text-sm text-danger-700"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
        <Link href="/student" className="btn-student mt-5 px-6 py-2.5">
          العودة للوحة
        </Link>
      </main>
    );
  }

  if (result) {
    const percent = Math.round((result.score / Math.max(1, result.total)) * 100);
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="card p-6 text-center"
        >
          <p className="text-sm font-semibold text-ink-muted">
            نتيجتك في {subject}
            {result.late ? " (الوقت خلص)" : ""}
          </p>
          <p className="mt-2 text-5xl font-bold text-sky-700">{formatPercentAr(percent)}</p>
          <p className="mt-1 text-ink-soft">
            {toArabicDigits(result.score)} من {toArabicDigits(result.mcq_total ?? result.total)} إجابة
            اختيار من متعدد
            {result.total > (result.mcq_total ?? result.total)
              ? ` · و${countPhrase(result.total - (result.mcq_total ?? result.total), QUESTIONS)} مكتوب تقيّمه بنفسك`
              : ""}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/student/quiz/new" className="btn-student px-5 py-2.5">
              كويز جديد
            </Link>
            <Link href="/student" className="btn-secondary px-5 py-2.5">
              اللوحة
            </Link>
          </div>
        </motion.div>

        <h2 className="mb-3 mt-6 text-lg font-bold text-ink">مراجعة الإجابات</h2>
        <ul className="space-y-3">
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
              <motion.li
                key={q.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.04, 0.4) }}
                className="card p-4"
              >
                <div className="flex items-start gap-2">
                  {r.format && r.format !== "mcq" ? (
                    <FileText size={20} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" />
                  ) : r.is_correct ? (
                    <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success-600" aria-hidden="true" />
                  ) : (
                    <XCircle size={20} className="mt-0.5 shrink-0 text-danger-600" aria-hidden="true" />
                  )}
                  <p className="font-semibold text-ink">
                    {toArabicDigits(i + 1)}. {isolateNotation(q.question)}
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
                    <p className="mt-1 whitespace-pre-wrap rounded-lg border border-line px-3 py-2 text-sm leading-7 text-ink-soft">
                      {r.written && r.written.trim() ? r.written : "ما كتبتش إجابة."}
                    </p>

                    <p className="mt-3 text-xs font-bold text-sky-800">{answerLabel}</p>
                    <p
                      className={`mt-1 whitespace-pre-wrap rounded-lg bg-sky-50 px-3 py-2 text-sm leading-7 text-ink-soft ${bidi(r.model_answer).align}`}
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
                              className={cn(
                                "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-right text-sm transition-colors",
                                checked
                                  ? "border-success-600 bg-success-50 text-success-700"
                                  : "border-line bg-white text-ink-soft hover:bg-surface-muted"
                              )}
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
                    <button
                      type="button"
                      onClick={() => void saveSelfMark(q.id, (r.scoring_points ?? []).length)}
                      className="btn-student mt-3 w-full py-2.5"
                    >
                      {savedMarks[String(q.id)] ? "تقييمك اتحفظ" : "احفظ تقييمي"}
                    </button>
                    </>
                  ) : null}
                    <button
                      type="button"
                      onClick={() => void saveSelfMark(q.id, (r.scoring_points ?? []).length, true)}
                      disabled={flaggedMarks[String(q.id)]}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-danger-700"
                    >
                      <Flag size={13} aria-hidden="true" />
                      {flaggedMarks[String(q.id)]
                        ? "وصلنا البلاغ"
                        : officialAnswer
                          ? "الإجابة النموذجية فيها خطأ؟"
                          : "الإجابة المرجّحة فيها خطأ؟"}
                    </button>
                  </div>
                ) : (
                <ul className="mt-3 space-y-1.5">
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
                      className={cn(
                        "rounded-lg border px-3 py-2 text-sm",
                        isAccepted
                          ? "border-success-600 bg-success-50 text-success-700"
                          : isChosen
                            ? "border-danger-600 bg-danger-50 text-danger-700"
                            : "border-line text-ink-soft"
                      )}
                    >
                      <span className="font-bold">{LETTERS[oi]}.</span>{" "}
                      <span className={bidi(opt).align} dir={bidi(opt).dir}>{opt}</span>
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
                  <p className="mt-2 text-xs leading-6 text-ink-muted">
                    <span className="font-bold">{r.answer_badge}</span>
                    {r.answer_note ? <span className="text-ink-muted"> — {r.answer_note}</span> : null}
                  </p>
                ) : null}
                {r.chosen === null && (!r.format || r.format === "mcq") ? (
                  <p className="mt-2 text-xs font-semibold text-warning-700">ما جاوبتش على السؤال ده.</p>
                ) : null}
                {r.explanation ? (
                  <div className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-ink-soft">
                    <strong className="text-sky-700">الشرح: </strong>
                    <span>{isolateNotation(r.explanation)}</span>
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
              </motion.li>
            );
          })}
        </ul>
      </main>
    );
  }

  const q = questions[index];
  if (!q) return null;
  const urgent = typeof remaining === "number" && remaining < 60_000;
  const progress = ((index + 1) / questions.length) * 100;

  return (
    <main className="content-print-guard mx-auto w-full max-w-2xl px-4 py-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link href="/student" className="tap gap-1 rounded-pill border border-line bg-surface px-3 py-2 text-sm font-bold text-ink-soft">
          خروج — إجاباتك محفوظة وتقدر تكمّل
        </Link>
      </div>
      <header className="card sticky top-2 z-10 flex items-center justify-between px-4 py-3">
        <div>
          <p className="text-sm font-bold text-ink">{subject}</p>
          <p className="text-xs text-ink-muted">
            أجبت عن {toArabicDigits(answered)} من {toArabicDigits(questions.length)}
          </p>
        </div>
        <div
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-lg font-bold",
            urgent ? "bg-danger-50 text-danger-700" : "bg-sky-50 text-sky-700"
          )}
          role="timer"
          aria-label="الوقت الباقي"
        >
          <Clock size={18} aria-hidden="true" />
          {remaining === null ? "من غير وقت" : formatClock(remaining)}
        </div>
      </header>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-sky-100">
        <motion.div
          className="h-full rounded-full bg-sky-600"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.3 }}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.section
          key={q.id}
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.2 }}
          className="card mt-4 p-5"
        >
          <p className="text-xs font-semibold text-ink-muted">
            السؤال {toArabicDigits(index + 1)} من {toArabicDigits(questions.length)}
          </p>
          {q.passage ? <PassageBlock text={q.passage} open /> : null}
          <h1 className={`mt-2 text-lg font-bold leading-8 text-ink ${bidi(q.question).align}`} dir={bidi(q.question).dir}>
            {q.question}
          </h1>
          <FigureBlock figures={q.figures} unavailable={q.figure_unavailable} />
          {q.format && q.format !== "mcq" ? (
            <div className="mt-4">
              <p className="text-xs font-semibold text-sky-800">
                سؤال مكتوب — اكتب إجابتك، وبعد التسليم هتشوف الإجابة المرجّحة وتقيّم نفسك بنقاطه.
              </p>
              <textarea
                value={typeof answers[String(q.id)] === "string" ? (answers[String(q.id)] as string) : ""}
                onChange={(event) => writeAnswer(q.id, event.target.value)}
                rows={7}
                placeholder="اكتب إجابتك هنا..."
                className="input mt-2 resize-y leading-7"
              />
            </div>
          ) : (
          <div className="mt-4 space-y-2.5">
            {q.options.map((opt, oi) => {
              const selected = answers[String(q.id)] === oi;
              return (
                <motion.button
                  key={oi}
                  type="button"
                  dir={bidi(opt).dir}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => choose(q.id, oi)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-4 py-3 transition-colors",
                    bidi(opt).dir === "ltr" ? "text-left" : "text-right",
                    selected
                      ? "border-sky-500 bg-sky-50"
                      : "border-line bg-white hover:bg-surface-muted"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      selected ? "bg-sky-600 text-white" : "bg-surface-muted text-ink-soft"
                    )}
                  >
                    {LETTERS[oi]}
                  </span>
                  <span className={`text-sm text-ink ${bidi(opt).align}`} dir={bidi(opt).dir}>{opt}</span>
                </motion.button>
              );
            })}
          </div>
          )}
        </motion.section>
      </AnimatePresence>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          className="btn-secondary px-4 py-2"
        >
          <ChevronRight size={16} aria-hidden="true" />
          السابق
        </button>

        {index < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="btn-student px-5 py-2"
          >
            التالي
            <ChevronLeft size={16} aria-hidden="true" />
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
            className="btn-success px-5 py-2"
          >
            {submitting ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} aria-hidden="true" />
            )}
            تسليم الكويز
          </button>
        )}
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-1.5" aria-label="روح لأي سؤال">
        {questions.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`السؤال ${i + 1}`}
            className={cn(
              "h-8 w-8 rounded-lg text-xs font-bold transition-colors",
              i === index
                ? "bg-sky-600 text-white"
                : answers[String(item.id)] !== undefined
                  ? "bg-sky-100 text-sky-700"
                  : "border border-line bg-white text-ink-muted"
            )}
          >
            {toArabicDigits(i + 1)}
          </button>
        ))}
      </div>

      {confirmOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 px-4 pb-6 sm:items-center sm:pb-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
        >
          <div className="w-full max-w-sm rounded-card border border-line bg-white p-5 shadow-pop">
            <h2 id="submit-confirm-title" className="text-lg font-extrabold text-ink">
              تسليم الكويز؟
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              ما جاوبتش على {countPhrase(missingCount, QUESTIONS)}. الإجابات اللي حليتها هتتسلّم زي
              ما هي، والباقي هيتحسب غلط.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  void submit();
                }}
                className="btn-success w-full px-5 py-2.5"
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                سلّم زي ما هو
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="tap w-full justify-center rounded-control border border-line bg-white px-5 py-2.5 text-sm font-bold text-ink-soft"
              >
                رجوع أحلّ الباقي
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
    }
