"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";
import { MathText } from "@/lib/latex";

interface BankQuestion {
  id: string;
  question: string;
  options: string[];
  options_latex?: string[];
  figures?: { url: string }[];
}

interface Reveal {
  chosen_index: number;
  correct_index: number | null;
  explanation: string | null;
}

/**
 * تصفّح بنك الأسئلة: مادة ← سؤال ورا سؤال ← كشف بعد الاختيار.
 *
 * الإجابة مالهاش وجود في الذاكرة قبل ما الطالب يختار: الشاشة بتطلبها من
 * `POST /api/student/bank` بعد الاختيار، والسيرفر بيرفض أي صف مش من البوابة.
 */
export default function BankBrowserClient({
  subjects,
}: {
  subjects: { subject: string; printable: number }[];
}) {
  const [subject, setSubject] = useState(subjects[0]?.subject ?? "");
  const [questions, setQuestions] = useState<BankQuestion[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(subjects[0]?.printable ?? 0);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // إعداد الامتحان: نفس محرك «كويز جديد» (POST /api/student/quiz/generate،
  // source=bank) — مفيش محرك تاني. الوقت بيتحسب على السيرفر من `started_at`.
  const router = useRouter();
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState<number | null>(10);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [starting, setStarting] = useState(false);

  const load = useCallback(
    async (nextSubject: string, nextPage: number) => {
      setBusy(true);
      setError(null);
      setReveal(null);
      setPicked(null);
      try {
        const response = await fetch(
          `/api/student/bank?subject=${encodeURIComponent(nextSubject)}&page=${nextPage}`
        );
        const body = (await response.json().catch(() => null)) as
          | { error?: string; questions?: BankQuestion[]; total?: number; has_more?: boolean }
          | null;
        if (!response.ok || !body?.questions) {
          setError(body?.error ?? "مقدرناش نجيب الأسئلة دلوقتي.");
          return;
        }
        setQuestions(body.questions);
        setTotal(body.total ?? body.questions.length);
        setHasMore(Boolean(body.has_more));
        setPage(nextPage);
        setIndex(0);
      } catch {
        setError("مفيش اتصال. جرّب تاني.");
      } finally {
        setBusy(false);
      }
    },
    []
  );

  useEffect(() => {
    if (subject) void load(subject, 0);
  }, [subject, load]);

  const current = questions?.[index] ?? null;

  async function choose(position: number) {
    if (!current || reveal || busy) return;
    setPicked(position);
    setBusy(true);
    try {
      const response = await fetch("/api/student/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: current.id, choice_index: position }),
      });
      const body = (await response.json().catch(() => null)) as (Reveal & { error?: string }) | null;
      if (!response.ok || !body) {
        setError(body?.error ?? "مقدرناش نجيب الإجابة.");
        setPicked(null);
        return;
      }
      setReveal(body);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setPicked(null);
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setReveal(null);
    setPicked(null);
    if (index + 1 < (questions?.length ?? 0)) {
      setIndex(index + 1);
      return;
    }
    if (hasMore) void load(subject, page + 1);
  }

  async function startExam() {
    if (!subject || starting) return;
    setStarting(true);
    setError(null);
    try {
      const response = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          num_questions: Math.max(3, Math.min(20, Math.min(count, total || count))),
          time_limit_minutes: minutes,
          difficulty,
          source: "bank",
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; session_id?: string } | null;
      if (!response.ok || !body?.session_id) {
        setError(body?.error ?? "مقدرناش نجهّز الامتحان دلوقتي.");
        return;
      }
      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-panel border border-line bg-surface p-4">
        <label className="block text-sm font-bold text-ink" htmlFor="bank-subject">
          المادة
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            id="bank-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="min-w-48 rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
          >
            {subjects.map((item) => (
              <option key={item.subject} value={item.subject}>
                {item.subject} — {toArabicDigits(item.printable)}
              </option>
            ))}
          </select>
          <span className="text-caption text-ink-muted">
            {toArabicDigits(total)} سؤال متاح في المادة دي
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-bold text-ink">
            عدد الأسئلة
            <input
              type="number"
              min={3}
              max={Math.min(20, Math.max(3, total))}
              value={count}
              onChange={(event) => setCount(Number(event.target.value) || 10)}
              className="mt-1 w-full rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
            />
            <span className="mt-1 block text-caption font-normal text-ink-muted">
              المتاح: {toArabicDigits(Math.min(20, total))}
            </span>
          </label>
          <label className="text-sm font-bold text-ink">
            الوقت
            <select
              value={minutes === null ? "none" : String(minutes)}
              onChange={(event) => setMinutes(event.target.value === "none" ? null : Number(event.target.value))}
              className="mt-1 w-full rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
            >
              <option value="none">من غير وقت</option>
              <option value="5">٥ دقايق</option>
              <option value="10">١٠ دقايق</option>
              <option value="15">١٥ دقيقة</option>
              <option value="20">٢٠ دقيقة</option>
            </select>
          </label>
          <label className="text-sm font-bold text-ink">
            المستوى
            <select
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value as "easy" | "medium" | "hard")}
              className="mt-1 w-full rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
            >
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={startExam}
              disabled={starting || !subject}
              className="w-full rounded-control bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {starting ? "بنجهّز…" : "ابدأ امتحان"}
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-panel border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          {error}
        </p>
      ) : null}

      {busy && !current ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 size={16} className="animate-spin" /> بنجيب الأسئلة…
        </p>
      ) : null}

      {current ? (
        <div className="rounded-panel border border-line bg-surface p-5">
          <div className="flex items-center justify-between text-caption text-ink-muted">
            <span>
              سؤال {toArabicDigits(index + 1)} من {toArabicDigits(total)}
            </span>
            <span>{subject}</span>
          </div>

          {current.figures && current.figures.length > 0 ? (
            <div className="mt-3 space-y-2">
              {current.figures.map((figure, figureIndex) => (
                // eslint-disable-next-line @next/next/no-img-element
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

          <p className="mt-3 text-base font-bold leading-9 text-ink">{current.question}</p>

          <ol className="mt-3 space-y-2">
            {current.options.map((option, position) => {
              const latex = current.options_latex?.[position];
              const isChosen = picked === position;
              const isCorrect = reveal?.correct_index === position;
              const state = reveal
                ? isCorrect
                  ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                  : isChosen
                    ? "border-rose-300 bg-rose-50 text-rose-900"
                    : "border-line bg-surface text-ink-soft"
                : "border-line bg-white text-ink-soft hover:border-sky-300";
              return (
                <li key={position}>
                  <button
                    type="button"
                    onClick={() => choose(position)}
                    disabled={Boolean(reveal) || busy}
                    className={`flex w-full items-start gap-2 rounded-control border px-3 py-2 text-start text-sm leading-8 ${state}`}
                  >
                    <span className="font-bold">{toArabicDigits(position + 1)}.</span>
                    <span className="min-w-0">
                      {typeof latex === "string" && latex.trim() ? <MathText text={latex} /> : option}
                    </span>
                    {reveal && isCorrect ? <CheckCircle2 size={16} className="mt-2 shrink-0" /> : null}
                    {reveal && isChosen && !isCorrect ? <XCircle size={16} className="mt-2 shrink-0" /> : null}
                  </button>
                </li>
              );
            })}
          </ol>

          {reveal ? (
            <div className="mt-4 rounded-control border border-line bg-slate-50 p-4 text-slate-900">
              <p className="text-sm leading-8 text-slate-900">
                <span className="font-extrabold">الإجابة الصح: </span>
                {typeof reveal.correct_index === "number"
                  ? toArabicDigits(reveal.correct_index + 1)
                  : "مش متاحة"}
              </p>
              {reveal.explanation ? (
                <p className="mt-2 text-sm leading-8 text-slate-900">
                  <span className="font-extrabold">الشرح: </span>
                  {reveal.explanation}
                </p>
              ) : null}
              <button
                type="button"
                onClick={next}
                disabled={busy}
                className="mt-3 rounded-control bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                السؤال اللي بعده
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!busy && questions && questions.length === 0 ? (
        <p className="rounded-panel border border-line bg-surface p-4 text-sm text-ink-soft">
          المادة دي أسئلتها جاري إضافتها.
        </p>
      ) : null}
    </div>
  );
}
