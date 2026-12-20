"use client";

import { countPhrase, QUESTIONS } from "@/lib/arabic-count";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface Subject {
  id: string;
  name: string;
  language: string;
  printable?: number;
  waiting?: number;
  waitingSymbols?: number;
}

const DIFFICULTIES = [
  { value: "easy", label: "سهل", hint: "أساسي" },
  { value: "medium", label: "متوسط", hint: "مستوى المنهج" },
  { value: "hard", label: "صعب", hint: "مستويات عليا" },
] as const;

const ALL_COUNTS = [5, 10, 15, 20];
const TIMES = [5, 10, 15, 20, 30, 45, 60];

export default function NewQuizPage() {
  const router = useRouter();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [count, setCount] = useState(10);
  const [planLabel, setPlanLabel] = useState<string | null>(null);
  const [counts, setCounts] = useState<number[]>(ALL_COUNTS);
  const [minutes, setMinutes] = useState(15);
  const [untimed, setUntimed] = useState(false);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  // المواد اللي لسه مفيهاش أسئلة قابلة للطبع: بتظهر باسمها وحالتها، مش بتختفي.
  const coming = subjects.filter((s) => s.printable === 0);
  // المادة المختارة: عشان السطر اللي بيقول كام سؤال لسه بيتظبط يخصها هي.
  const selectedSubject = subjects.find((s) => s.name === subject);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/student/plan");
        if (!response.ok) return;
        const body = (await response.json()) as {
          label?: string;
          limits?: { questionsPerQuiz?: number };
        };
        const cap = body.limits?.questionsPerQuiz;
        if (!alive || !cap) return;
        setPlanLabel(body.label ?? null);
        const allowed = ALL_COUNTS.filter((n) => n <= cap);
        setCounts(allowed);
        setCount((current) => (allowed.includes(current) ? current : allowed[allowed.length - 1] ?? 5));
      } catch {
        // الشاشة بتشتغل بقائمة الأسئلة الافتراضية، والسيرفر بيفرض الحد على أي حال.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/student/options");
        if (!response.ok) throw new Error("failed");
        const data = (await response.json()) as {
          subjects: Subject[];
          track_id?: string | null;
          track_subjects?: {
            id: string;
            name: string;
            printable: number;
            waiting?: number;
            waitingSymbols?: number;
          }[];
          profile_subject_id?: string | null;
        };
        if (!cancelled) {
          const list: Subject[] = (data.track_subjects ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            language: "ar",
            printable: item.printable,
            waiting: item.waiting ?? 0,
            waitingSymbols: item.waitingSymbols ?? 0,
          }));
          setTrackId(data.track_id ?? null);
          setSubjects(list);
          const own = data.profile_subject_id
            ? list.find((item) => item.id === data.profile_subject_id)
            : undefined;
          // مادة بعدد صفر بتظهر في القائمة بس مش بتتختار، فمينفعش تكون الاختيار
          // الافتراضي وإلا الطالب بيدوس «اعمل الكويز» على مادة مفيهاش أسئلة.
          const first = (own && (own.printable ?? 0) > 0 ? own : undefined) ??
            list.find((i) => (i.printable ?? 0) > 0);
          if (first) setSubject(first.name);
        }
      } catch {
        if (!cancelled) setError("مقدرناش نحمّل المواد. حدّث الصفحة.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generating) return;
    setError(null);

    if (!subject) {
      setError("اختار المادة.");
      return;
    }

    setGenerating(true);
    try {
      const response = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          topic: topic.trim() || undefined,
          difficulty,
          num_questions: count,
          time_limit_minutes: untimed ? null : minutes,
          source: "bank",
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        session_id?: string;
      };

      if (!response.ok || !body.session_id) {
        setError(body.error ?? "مقدرناش نعمل الكويز. جرّب تاني.");
        setGenerating(false);
        return;
      }

      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setGenerating(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <Link
        href="/student"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-sky-600"
      >
        <ArrowRight size={16} aria-hidden="true" />
        العودة للوحة
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="card mt-4 p-5 sm:p-7"
      >
        <h1 className="text-2xl font-bold text-ink">كويز جديد</h1>
        <p className="mt-1 text-sm text-ink-muted">حدّد اللي عايزه، وإحنا نجهّز الأسئلة بالذكاء الاصطناعي.</p>

        {generating ? (
          <div className="py-14 text-center" role="status" aria-live="polite">
            <motion.span
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sky-100 text-sky-600"
              animate={{ scale: [1, 1.12, 1] }}
              transition={{ duration: 1.4, repeat: Infinity }}
            >
              <Sparkles size={30} aria-hidden="true" />
            </motion.span>
            <p className="mt-4 text-lg font-bold text-ink">بنجهّز أسئلتك...</p>
            <p className="mt-1 text-sm text-ink-muted">ممكن ياخد لحد نص دقيقة.</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-ink-muted">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            بيتحمّل...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            <div>
              <label htmlFor="quiz-subject" className="label">
                المادة
              </label>
              <select
                id="quiz-subject"
                className="input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.name} disabled={s.printable === 0}>
                    {s.name}
                    {typeof s.printable === "number"
                      ? s.printable === 0
                        ? " — لسه مفيش أسئلة (بتنزل قريب)"
                        : ` — ${s.printable} سؤال`
                      : ""}
                  </option>
                ))}
              </select>
              {selectedSubject && (selectedSubject.waiting ?? 0) > 0 && (
                <p className="mt-2 text-xs leading-6 text-ink-muted">
                  وفيه {selectedSubject.waiting} سؤال في {selectedSubject.name} لسه بيتظبط
                  {(selectedSubject.waitingSymbols ?? 0) > 0
                    ? ` (${selectedSubject.waitingSymbols} منهم رموز علمية لسه ماتكتبتش)`
                    : ""}
                  ، وبيدخل أول ما يتظبط.
                </p>
              )}
              {coming.length > 0 && (
                <p className="mt-2 text-xs leading-6 text-ink-muted">
                  {coming.map((s) => s.name).join(" و")}
                  {coming.length > 1 ? " بينزلوا" : " بينزل"} قريب. المادة ظاهرة عندك من أول يوم،
                  والأسئلة بتتضاف أول ما تتراجع.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="quiz-topic" className="label">
                الدرس أو الموضوع (اختياري)
              </label>
              <input
                id="quiz-topic"
                className="input"
                placeholder="مثال: المعادلات من الدرجة الثانية"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                maxLength={200}
              />
            </div>

            <fieldset>
              <legend className="label">مستوى الصعوبة</legend>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDifficulty(d.value)}
                    className={cn(
                      "rounded-control border px-2 py-3 text-center transition-all duration-200 ease-smooth",
                      difficulty === d.value
                        ? "border-sky-500 bg-sky-50 shadow-[inset_0_1px_0_0_var(--card-hi)]"
                        : "border-line bg-surface hover:border-line-strong hover:bg-surface-muted"
                    )}
                  >
                    <span className="block text-sm font-bold text-ink">{d.label}</span>
                    <span className="block text-xs text-ink-muted">{d.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="quiz-count" className="label">
                  عدد الأسئلة
                </label>
                <select
                  id="quiz-count"
                  className="input"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {counts.map((n) => (
                    <option key={n} value={n}>
                      {countPhrase(n, QUESTIONS)}
                    </option>
                  ))}
                </select>
                {planLabel ? (
                  <p className="mt-1 text-xs text-ink-muted">باقتك: {planLabel}</p>
                ) : null}
              </div>
              <div>
                <label htmlFor="quiz-time" className="label">
                  الوقت
                </label>
                <select
                  id="quiz-time"
                  className="input"
                  value={untimed ? 0 : minutes}
                  disabled={untimed}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                >
                  {TIMES.map((n) => (
                    <option key={n} value={n}>
                      {n} دقيقة
                    </option>
                  ))}
                </select>
                <label className="mt-2 flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    checked={untimed}
                    onChange={(e) => setUntimed(e.target.checked)}
                  />
                  من غير وقت
                </label>
              </div>
            </div>

            {error ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-control border border-danger-100 bg-danger-50 px-3.5 py-2.5 text-sm text-danger-700"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <button type="submit" className="btn-student w-full py-3">
              <Sparkles size={18} aria-hidden="true" />
              جهّز الكويز
            </button>
          </form>
        )}
      </motion.div>
    </main>
  );
                }
