"use client";

import { countPhrase, QUESTIONS } from "@/lib/arabic-count";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import StudentSections from "@/components/student/StudentSections";
import DemoIcon from "@/components/student/DemoIcon";
import { SubjectGlyph, subjectStyle } from "@/components/student/DemoBodies";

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
  { value: "expert", label: "متفوق", hint: "أفكار صعبة مركّبة" },
] as const;

const ALL_COUNTS = [5, 10, 15, 20];
const TIMES = [5, 10, 15, 20, 30, 45, 60];

export default function NewQuizPage() {
  const router = useRouter();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard" | "expert">("medium");
  const [count, setCount] = useState(10);
  const [planLabel, setPlanLabel] = useState<string | null>(null);
  const [counts, setCounts] = useState<number[]>(ALL_COUNTS);
  const [minutes, setMinutes] = useState(15);
  const [untimed, setUntimed] = useState(false);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  // المواد اللي فيها أسئلة بس هي اللي بتظهر في الاختيار: مادة فاضية في القايمة
  // بتقرا عند الطالب إن المنصة ناقصة، مش إن المادة لسه.
  const available = subjects.filter((s) => (s.printable ?? 0) > 0);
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
    await startQuiz(subject);
  }

  /** ضغطة بطاقة المادة تبدأ فورًا زي quick-bank في الديمو (5 أسئلة/5 دقائق
      لو البدء من البطاقة، وإعدادات النموذج لو من زر «جهّز الكويز»). */
  async function startQuiz(chosen: string, quick = false) {
    if (generating) return;
    setError(null);
    if (!chosen) {
      setError("اختار المادة.");
      return;
    }

    setGenerating(true);
    try {
      const response = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: chosen,
          topic: quick ? undefined : topic.trim() || undefined,
          difficulty,
          num_questions: quick ? Math.min(5, count) : count,
          time_limit_minutes: quick ? 5 : untimed ? null : minutes,
          source: "bank",
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        session_id?: string;
        mix?: { note?: string };
      };

      if (!response.ok || !body.session_id) {
        setError(body.error ?? "مقدرناش نعمل الكويز. جرّب تاني.");
        setGenerating(false);
        return;
      }

      try {
        if (body.mix?.note) sessionStorage.setItem(`quiz-mix-${body.session_id}`, body.mix.note);
      } catch { /* التخزين مش متاح: الكويز بيكمل عادي */ }
      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setGenerating(false);
    }
  }

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="bolt" title="كويز جديد" description="اختبار سريع دلوقتي — اختر مادة وابدأ فورًا." className="mt-5" />
      {!loading && available.length ? (
        <div className="grid g3">
          {available.map((item) => {
            const style = subjectStyle(item.name);
            const active = subject === item.name;
            return (
              <button
                key={item.id}
                type="button"
                className="subject"
                aria-pressed={active}
                onClick={() => { setSubject(item.name); void startQuiz(item.name, true); }}
                style={{
                  textAlign: "start",
                  borderColor: active ? style.color : undefined,
                  boxShadow: active ? `0 0 0 2px ${style.color}` : undefined,
                }}
              >
                <div className="top">
                  <span className="sic" style={{ background: style.soft, color: style.color }}>
                    <SubjectGlyph name={item.name} />
                  </span>
                  <span>
                    <b>{item.name}</b>
                    <span className="small muted" style={{ display: "block" }}>
                      5 أسئلة • 5 دقائق · {countPhrase(item.printable ?? 0, QUESTIONS)} جاهزة
                    </span>
                  </span>
                </div>
                <span className="pill teal" style={{ marginTop: ".6rem" }}>
                  ابدأ الكويز <DemoIcon name="bolt" />
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="card mt"
      >
        {generating ? (
          <div style={{ padding: "2rem 0" }} role="status" aria-live="polite" aria-busy="true">
            <p style={{ textAlign: "center", fontSize: "1.15rem", fontWeight: 800 }}>بنجهّز أسئلتك…</p>
            <p className="small muted" style={{ textAlign: "center" }}>ممكن ياخد لحد نص دقيقة.</p>
            <div className="grid" style={{ gap: ".6rem", marginTop: "1.2rem" }}>
              <div className="skeleton" style={{ height: 24, width: "66%" }} />
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton" style={{ height: 56 }} />
              ))}
            </div>
          </div>
        ) : loading ? (
          <div className="grid" style={{ gap: "1rem", padding: "1.2rem 0" }} aria-busy="true" aria-live="polite">
            <div className="skeleton" style={{ height: 44 }} />
            <div className="skeleton" style={{ height: 44 }} />
            <div className="skeleton" style={{ height: 44, width: "50%" }} />
            <span className="sr-only">بيتحمّل…</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid" style={{ gap: "1.1rem" }} noValidate>
            {available.length === 0 ? (
              <div className="empty">
                <b>مواد صفك جاري الإضافة</b>
                <p className="small">بنجهّز أسئلتها وبتظهر أول ما تبقى جاهزة — مش محتاج تعمل حاجة.</p>
              </div>
            ) : null}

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
                {available.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                    {` — ${countPhrase(s.printable ?? 0, QUESTIONS)}${
                      (s.waiting ?? 0) > 0
                        ? `، و${countPhrase(s.waiting ?? 0, QUESTIONS)} لسه بتنزل`
                        : ""
                    }`}
                  </option>
                ))}
              </select>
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
              <div className="chips">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDifficulty(d.value)}
                    aria-pressed={difficulty === d.value}
                    data-state={difficulty === d.value ? "selected" : undefined}
                    className={`chip${difficulty === d.value ? " on" : ""}`}
                  >
                    {d.label} — {d.hint}
                  </button>
                ))}
              </div>
              <p className="small muted" style={{ marginTop: ".4rem" }}>
                الأسئلة عشوائية نص وصور: ٢٥٪ منها بصور بقدر توفرها في المادة، ومتدرجة من الأسهل للأصعب حسب المستوى. النسبة الفعلية بتظهر فوق الكويز.
              </p>
            </fieldset>

            <div className="grid g2">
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
                  <p className="small muted">باقتك: {planLabel}</p>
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
                <label className="small" style={{ display: "flex", minHeight: 44, cursor: "pointer", alignItems: "center", gap: ".6rem" }}>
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
                className="alert-error"
              >
                <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </p>
            ) : null}

            <button type="submit" disabled={available.length === 0} className="btn teal block">
              <DemoIcon name="play" size={19} /> جهّز الكويز
            </button>
          </form>
        )}
      </motion.div>
    </PageShell>
  );
                }
