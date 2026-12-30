"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";
import { toArabicDigits } from "@/lib/utils";
import {
  buildExamRoundProgress,
  clearExamRoundProgress,
  loadExamRoundProgress,
  saveExamRoundProgress,
  type ExamRoundPublicQuestion,
} from "@/lib/exam-round-progress";

type Question = ExamRoundPublicQuestion;

interface ReviewItem {
  id: number;
  format: string;
  question: string;
  options: string[];
  chosen: number | null;
  correct_index: number | null;
  accepted_indices: number[];
  is_correct: boolean | null;
  explanation: string;
  model_answer: string | null;
}

interface ActiveRound {
  id: string;
  subject: string;
  questions: Question[];
}

export default function ExamRoundClient({
  subjects,
  remaining,
  planLabel,
  userId,
}: {
  subjects: { subject: string; count: number }[];
  remaining: number | null;
  planLabel: string;
  /** مفتاح الحفظ المحلي مربوط بصاحب الجولة، فطالب تاني على نفس الجهاز مايشوفش تقدّمه. */
  userId: string;
}) {
  const [subject, setSubject] = useState(subjects[0]?.subject ?? "");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard" | "expert">("medium");
  const [round, setRound] = useState<ActiveRound | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; total: number; wrong: number; written: number; review: ReviewItem[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  // مراجع للحفظ الفوري (نفس أسلوب الكويز: كتابة محلية مع كل اختيار)،
  // ولتفريغ آخر حالة عند إخفاء الصفحة/الخروج منها من غير ما نستنى إعادة رسم.
  const roundRef = useRef<ActiveRound | null>(null);
  const answersRef = useRef<Record<string, number>>({});
  const startedAtRef = useRef(0);
  const lastIndexRef = useRef(0);
  const scrollYRef = useRef(0);
  const pendingScrollRef = useRef<number | null>(null);
  const submittingRef = useRef(false);

  const persist = useCallback(() => {
    const active = roundRef.current;
    if (!active) return;
    const progress = buildExamRoundProgress({
      roundId: active.id,
      subject: active.subject,
      questions: active.questions,
      answers: answersRef.current,
      startedAt: startedAtRef.current || Date.now(),
      scrollY: scrollYRef.current,
      lastIndex: lastIndexRef.current,
      now: Date.now(),
    });
    if (progress) saveExamRoundProgress(window.localStorage, userId, progress);
  }, [userId]);

  const forgetProgress = useCallback(
    (roundId?: string) => {
      clearExamRoundProgress(window.localStorage, userId, roundId);
    },
    [userId]
  );

  // استرجاع جولة شغالة عند إعادة الفتح: نفس الجولة اللي السيرفر أنشأها
  // وحسبها على حد اليوم، بإجاباتها وموضعها. مفيش جولة جديدة بتتخلق هنا.
  useEffect(() => {
    const saved = loadExamRoundProgress(window.localStorage, userId, Date.now());
    if (!saved) return;
    const active: ActiveRound = { id: saved.roundId, subject: saved.subject, questions: saved.questions };
    roundRef.current = active;
    answersRef.current = saved.answers;
    startedAtRef.current = saved.startedAt;
    lastIndexRef.current = saved.lastIndex;
    scrollYRef.current = saved.scrollY;
    pendingScrollRef.current = saved.scrollY > 0 ? saved.scrollY : null;
    setRound(active);
    setAnswers(saved.answers);
    setRestored(true);
    if (subjects.some((item) => item.subject === saved.subject)) setSubject(saved.subject);
    // مرة واحدة عند الفتح؛ subjects ثابتة من السيرفر لعمر الصفحة.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // الرجوع لموضع التمرير المحفوظ بعد ما الأسئلة تترسم.
  useEffect(() => {
    if (!round || pendingScrollRef.current === null) return;
    const top = pendingScrollRef.current;
    pendingScrollRef.current = null;
    const frame = window.requestAnimationFrame(() => window.scrollTo({ top, behavior: "auto" }));
    return () => window.cancelAnimationFrame(frame);
  }, [round]);

  // حفظ الموضع أثناء التمرير (مخفّف)، وتفريغ أخير عند الإخفاء/الخروج:
  // قفل التبويب أو التنقل لقسم تاني مايضيّعش آخر إجابة/موضع.
  useEffect(() => {
    if (!round) return;
    let timer: number | null = null;
    const onScroll = () => {
      scrollYRef.current = window.scrollY;
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        persist();
      }, 400);
    };
    const flush = () => {
      scrollYRef.current = window.scrollY;
      persist();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [round, persist]);

  async function start() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/student/exam-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, difficulty }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; round_id?: string; questions?: Question[] }
        | null;
      if (!response.ok || !body?.round_id || !body.questions) {
        setError(body?.error ?? "مقدرناش نبدأ الجولة.");
        return;
      }
      // جولة جديدة بتحل محل أي تقدّم قديم، وبتتحفظ فورًا: إعادة تحميل
      // بعد البدء مباشرة ترجع لنفس الأسئلة حتى قبل أول إجابة.
      forgetProgress();
      const active: ActiveRound = { id: body.round_id, subject, questions: body.questions };
      roundRef.current = active;
      answersRef.current = {};
      startedAtRef.current = Date.now();
      lastIndexRef.current = 0;
      scrollYRef.current = 0;
      submittingRef.current = false;
      setRound(active);
      setAnswers({});
      setRestored(false);
      persist();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!round || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/student/exam-round/${round.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersRef.current }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; score?: number; total?: number; wrong?: number; written?: number; review?: ReviewItem[] }
        | null;
      if (!response.ok) {
        // 409/404: الجولة اتسلّمت (يمكن من جهاز تاني) أو مش موجودة.
        // التقدّم المحلي مالوش قيمة بعد كده، ومسحه بيحرر الطالب يبدأ
        // جولة جديدة بدل ما يفضل عالق في جولة مش هتتسلّم أبدًا.
        // أي خطأ تاني (اتصال/سيرفر) بيخلي التقدّم محفوظ للمحاولة تاني.
        if (response.status === 409 || response.status === 404) {
          forgetProgress(round.id);
          roundRef.current = null;
          answersRef.current = {};
          setRound(null);
          setAnswers({});
          setRestored(false);
        } else {
          submittingRef.current = false;
        }
        setError(body?.error ?? "مقدرناش نسلّم الجولة.");
        return;
      }
      // التسليم نجح: التقدّم المحلي بيتمسح زي الكويز بالظبط.
      forgetProgress(round.id);
      roundRef.current = null;
      answersRef.current = {};
      setResult({ score: body?.score ?? 0, total: body?.total ?? 0, wrong: body?.wrong ?? 0, written: body?.written ?? 0, review: body?.review ?? [] });
      setRound(null);
      setAnswers({});
      setRestored(false);
    } catch {
      submittingRef.current = false;
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  function choose(questionId: number, optionIndex: number, index: number) {
    const next = { ...answersRef.current, [String(questionId)]: optionIndex };
    answersRef.current = next;
    lastIndexRef.current = index;
    scrollYRef.current = window.scrollY;
    setAnswers(next);
    persist();
  }

  return (
    <div className="grid" style={{ gap: "1rem" }}>
      {restored && round ? (
        <p className="sr-only" role="status">
          تمت استعادة تقدّم جولتك المحفوظ على الجهاز ده، كمّل من مكان ما وقفت.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="alert-error">
          <DemoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}

      {result ? (
        <section className="hero-band blue">
          <h2 style={{ fontSize: "1.4rem", fontWeight: 800 }}>
            {result.total > 0
              ? `نتيجتك: ${toArabicDigits(result.score)} من ${toArabicDigits(result.total)}`
              : "الأسئلة دي كلها مكتوبة، ومستنية تصحيح."}
          </h2>
          <p style={{ color: "#d7e6ff", margin: ".4rem 0 0" }}>
            {result.written > 0 ? (
              <span style={{ display: "block", marginTop: ".5rem", fontSize: ".85rem", fontWeight: 600 }}>
                و{toArabicDigits(result.written)} سؤال مكتوب مستني تصحيح، مش محسوب في الدرجة.
              </span>
            ) : null}
            {result.wrong > 0
              ? `${toArabicDigits(result.wrong)} سؤال غلط راحوا لجدول المراجعة، وهيرجعوا لك على التباعد.`
              : "كل الأسئلة صح. جرّب مادة تانية أو مستوى أصعب."}
          </p>
        </section>
      ) : null}

      {result && result.review.length > 0 ? (
        <div className="grid" style={{ gap: ".9rem" }}>
          <h2 style={{ fontSize: "1.2rem", fontWeight: 800 }}>مراجعة الإجابات</h2>
          {result.review.map((item, index) => (
            <section key={item.id} className="card">
              <p style={{ fontWeight: 700, lineHeight: 1.8, wordBreak: "break-word" }}>
                <span className="muted">سؤال {toArabicDigits(index + 1)}. </span>
                {item.question}
              </p>
              {item.is_correct !== null ? (
                <p style={{ marginTop: ".4rem" }}>
                  <span className={`pill ${item.is_correct ? "green" : "rose"}`}>
                    {item.is_correct ? "✓ صح" : "✗ غلط"}
                  </span>
                </p>
              ) : null}
              {item.options.length > 0 ? (
                <div className="grid" style={{ gap: ".7rem", marginTop: ".8rem" }}>
                  {item.options.map((option, optionIndex) => {
                    const accepted = item.accepted_indices.length > 0
                      ? item.accepted_indices
                      : item.correct_index === null ? [] : [item.correct_index];
                    const isAccepted = accepted.includes(optionIndex);
                    const isChosen = item.chosen === optionIndex;
                    return (
                      <div
                        key={optionIndex}
                        data-state={isAccepted ? "correct" : isChosen ? "wrong" : undefined}
                        className={`opt${isAccepted ? " right" : isChosen ? " wrong" : ""}`}
                        style={{ display: "flex" }}
                      >
                        <span className="letter" aria-hidden="true">
                          {["أ", "ب", "ج", "د", "هـ", "و"][optionIndex] ?? optionIndex + 1}
                        </span>
                        <span style={{ wordBreak: "break-word" }}>{option}</span>
                        {isAccepted && isChosen ? (
                          <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك — صح)</span>
                        ) : isAccepted ? (
                          <span className="ms-2 whitespace-nowrap text-xs font-bold">(الإجابة الصحيحة)</span>
                        ) : isChosen ? (
                          <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك)</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {item.is_correct === false && item.chosen === null ? (
                <p className="small" style={{ marginTop: ".5rem", fontWeight: 600 }}>ما جاوبتش على السؤال ده، واتضاف لقائمة أخطائك.</p>
              ) : item.is_correct === false ? (
                <p className="small" style={{ marginTop: ".5rem", fontWeight: 600 }}>اتضاف لقائمة أخطائك وهيرجع لك في المراجعة.</p>
              ) : null}
              {item.model_answer ? (
                <div className="explanation" style={{ marginTop: ".8rem" }}>
                  <p style={{ fontWeight: 800 }}>نموذج الإجابة</p>
                  <p style={{ lineHeight: 1.9, whiteSpace: "pre-wrap" }}>{item.model_answer}</p>
                </div>
              ) : null}
              <div className="explanation" style={{ marginTop: ".8rem" }}>
                <p style={{ fontWeight: 800 }}>الشرح</p>
                <p style={{ lineHeight: 1.9 }}>{item.explanation}</p>
              </div>
            </section>
          ))}
          {result.wrong > 0 ? (
            <a href="/student/mistakes" className="btn teal" style={{ textDecoration: "none", textAlign: "center" }}>
              راجع أخطائك
            </a>
          ) : null}
        </div>
      ) : null}

      {!round ? (
        <>
          <section className="hero-band blue">
            <h2 style={{ fontSize: "1.4rem", fontWeight: 800 }}>
              امتحان محاكاة{subject ? ` — ${subject}` : ""}
            </h2>
            <p style={{ color: "#d7e6ff", margin: ".4rem 0 1rem" }}>
              أسئلة بأسلوب الامتحان من كل الفصول.
            </p>
            <div className="chips" role="group" aria-label="مستوى الصعوبة" style={{ marginBottom: "1rem" }}>
              {(
                [
                  ["easy", "سهل"],
                  ["medium", "متوسط"],
                  ["hard", "صعب"],
                  ["expert", "متفوق"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`chip${difficulty === value ? " on" : ""}`}
                  aria-pressed={difficulty === value}
                  onClick={() => setDifficulty(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {subjects.length === 0 ? (
              <p style={{ color: "#d7e6ff" }}>
                البنك لسه مفيهوش أسئلة — اعمل كويز من مذكراتك الأول، وأسئلته بتتحفظ في البنك وتفتح الجولات.
              </p>
            ) : (
              <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "center" }}>
                <label htmlFor="round-subject" className="sr-only">اختار المادة</label>
                <select
                  id="round-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  style={{ borderRadius: 11, padding: ".65rem .9rem", border: 0, fontWeight: 700 }}
                >
                  {subjects.map((item) => (
                    <option key={item.subject} value={item.subject}>
                      {item.subject} ({toArabicDigits(item.count)} سؤال)
                    </option>
                  ))}
                </select>
                <button type="button" onClick={start} disabled={busy} className="btn white">
                  {busy ? <DemoSpinner size={16} /> : null}
                  ابدأ جولة الامتحان <DemoIcon name="flag" />
                </button>
              </div>
            )}
          </section>
          <div className="metrics mt">
            <div className="metric">
              <span className="k"><DemoIcon name="doc" /> جولات باقية النهاردة</span>
              <div className="v num">{remaining === null ? "∞" : toArabicDigits(remaining)}</div>
              <span className="d muted">باقتك: {planLabel}</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="database" /> مواد متاحة</span>
              <div className="v num">{toArabicDigits(subjects.length)}</div>
              <span className="d muted">من مواد مسارك</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="clock" /> ترتيب الأسئلة</span>
              <div className="v" style={{ fontSize: "1.1rem", paddingTop: ".4rem" }}>عشوائي</div>
              <span className="d muted">جديد كل جولة، ثابت جواها</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="target" /> النتيجة</span>
              <div className="v" style={{ fontSize: "1.1rem", paddingTop: ".4rem" }}>فورية</div>
              <span className="d muted">والأخطاء بتروح للمراجعة</span>
            </div>
          </div>
        </>
      ) : (
        <div className="grid" style={{ gap: ".9rem" }}>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={Object.keys(answers).length}
            aria-valuemin={0}
            aria-valuemax={round.questions.length}
            aria-label="الأسئلة اللي جاوبتها"
          >
            <div
              
              style={{ width: `${round.questions.length ? (Object.keys(answers).length / round.questions.length) * 100 : 0}%` }}
            />
          </div>
          <p className="small" style={{ fontWeight: 600 }}>
            جاوبت {toArabicDigits(Object.keys(answers).length)} من {toArabicDigits(round.questions.length)}
          </p>
          {round.questions.map((question, index) => (
            <fieldset key={question.id} className="card" style={{ border: 0 }}>
              <legend className="small muted" style={{ fontWeight: 700, padding: "0 .3rem" }}>
                سؤال {toArabicDigits(index + 1)} من {toArabicDigits(round.questions.length)}
              </legend>
              <p style={{ fontSize: "1.15rem", fontWeight: 700, lineHeight: 1.8, marginBottom: "1rem", wordBreak: "break-word" }}>{question.question}</p>
              {question.figures?.map((figure, figureIndex) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={figureIndex}
                  src={figure.url}
                  alt="شكل السؤال"
                  loading="lazy"
                  style={{ maxWidth: "100%", height: "auto", borderRadius: 12, marginBottom: "1rem" }}
                />
              ))}
              <div className="grid" style={{ gap: ".7rem" }}>
                {question.options.map((option, optionIndex) => {
                  const selected = answers[String(question.id)] === optionIndex;
                  return (
                  <label
                    key={optionIndex}
                    data-state={selected ? "selected" : undefined}
                    className={`opt${selected ? " sel" : ""}`} style={{ cursor: "pointer", display: "flex" }}
                  >
                    <input
                      type="radio"
                      name={`q-${question.id}`}
                      checked={selected}
                      onChange={() => choose(question.id, optionIndex, index)}
                      className="sr-only"
                    />
                    <span className="letter" aria-hidden="true">
                      {["أ", "ب", "ج", "د", "هـ", "و"][optionIndex] ?? optionIndex + 1}
                    </span>
                    <span style={{ wordBreak: "break-word" }}>{option}</span>
                  </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <button type="button" onClick={submit} disabled={busy} className="btn teal block">
            {busy ? <DemoSpinner size={16} /> : null}
            سلّم الجولة
          </button>
        </div>
      )}
    </div>
  );
}
