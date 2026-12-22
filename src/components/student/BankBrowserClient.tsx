"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, PlayCircle } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";

interface Chapter {
  topic: string;
  count: number;
}

type Step = "subjects" | "chapters" | "settings";

/**
 * بنك الأسئلة كمسار اختبار، مش قائمة أسئلة مفتوحة:
 * مواد فقط ← فصول المادة ← إعدادات ← «ابدأ الاختبار» وعندها بس الأسئلة.
 *
 * مفيش أي نص سؤال أو إجابة بيتحمّل للواجهة قبل البدء: خطوة الفصول بتطلب
 * أعدادًا فقط من `GET /api/student/bank?chapters=1`، والأسئلة بتتولد على
 * السيرفر لحظة البدء بترتيب عشوائي جديد لكل محاولة.
 * الاختيارات بتتخزن في sessionStorage عشان الرجوع خطوة ما يضيّعهاش.
 */
export default function BankBrowserClient({
  subjects,
}: {
  subjects: { subject: string; printable: number }[];
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("subjects");
  const [subject, setSubject] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [untopiced, setUntopiced] = useState(0);
  const [total, setTotal] = useState(0);
  const [wholeSyllabus, setWholeSyllabus] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState<number | null>(10);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // استرجاع اختيارات الطالب لو رجع للصفحة أو حدّثها قبل البدء.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("bank-wizard") ?? "null") as {
        subject?: string; wholeSyllabus?: boolean; picked?: string[];
        count?: number; minutes?: number | null; difficulty?: "easy" | "medium" | "hard";
      } | null;
      if (saved?.subject && subjects.some((s) => s.subject === saved.subject)) {
        setSubject(saved.subject);
        setWholeSyllabus(saved.wholeSyllabus ?? true);
        setPicked(new Set(saved.picked ?? []));
        if (saved.count) setCount(saved.count);
        if (saved.minutes !== undefined) setMinutes(saved.minutes);
        if (saved.difficulty) setDifficulty(saved.difficulty);
      }
    } catch { /* اختيارات قديمة تالفة: نبدأ نضيف */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem("bank-wizard", JSON.stringify({
        subject, wholeSyllabus, picked: [...picked], count, minutes, difficulty,
      }));
    } catch { /* التخزين مش متاح: المسار بيكمل عادي */ }
  }, [subject, wholeSyllabus, picked, count, minutes, difficulty]);

  const available = useMemo(() => {
    if (wholeSyllabus) return total;
    return (chapters ?? []).filter((c) => picked.has(c.topic)).reduce((sum, c) => sum + c.count, 0);
  }, [wholeSyllabus, total, chapters, picked]);

  async function chooseSubject(next: string) {
    setSubject(next);
    setStep("chapters");
    setChapters(null);
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/student/bank?subject=${encodeURIComponent(next)}&chapters=1`);
      const body = (await response.json().catch(() => null)) as
        | { error?: string; chapters?: Chapter[]; total?: number; untopiced?: number }
        | null;
      if (!response.ok || !body?.chapters) {
        setError(body?.error ?? "مقدرناش نجيب فصول المادة دلوقتي.");
        return;
      }
      setChapters(body.chapters);
      setTotal(body.total ?? 0);
      setUntopiced(body.untopiced ?? 0);
      setPicked((current) => new Set([...current].filter((t) => body.chapters!.some((c) => c.topic === t))));
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  function toggleChapter(topic: string) {
    setWholeSyllabus(false);
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(topic)) next.delete(topic); else next.add(topic);
      return next;
    });
  }

  async function startExam() {
    if (!subject || starting) return;
    if (!wholeSyllabus && picked.size === 0) {
      setError("اختار فصل واحد على الأقل، أو اختار المنهج بالكامل.");
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const response = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          topics: wholeSyllabus ? undefined : [...picked],
          num_questions: Math.max(3, Math.min(20, Math.min(count, available || count))),
          time_limit_minutes: minutes,
          difficulty,
          source: "bank",
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; session_id?: string } | null;
      if (!response.ok || !body?.session_id) {
        setError(body?.error ?? "مقدرناش نجهّز الاختبار دلوقتي.");
        return;
      }
      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setStarting(false);
    }
  }

  const steps: { key: Step; label: string }[] = [
    { key: "subjects", label: "المادة" },
    { key: "chapters", label: "الفصول" },
    { key: "settings", label: "الإعدادات" },
  ];
  const stepIndex = steps.findIndex((s) => s.key === step);

  return (
    <div className="content-print-guard space-y-4">
      <ol className="flex items-center gap-2" aria-label="خطوات إعداد الاختبار">
        {steps.map((item, i) => (
          <li key={item.key} className="flex items-center gap-2">
            <span
              aria-current={step === item.key ? "step" : undefined}
              className={`flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm font-bold ${
                i === stepIndex
                  ? "bg-sky-600 text-white"
                  : i < stepIndex
                    ? "bg-sky-50 text-sky-800"
                    : "bg-surface-muted text-ink-muted"
              }`}
            >
              {i < stepIndex ? <Check size={14} aria-hidden="true" /> : null}
              {item.label}
            </span>
            {i < steps.length - 1 ? <span aria-hidden="true" className="text-ink-muted">←</span> : null}
          </li>
        ))}
      </ol>

      {error ? (
        <p role="alert" className="rounded-panel border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          {error}
        </p>
      ) : null}

      {step === "subjects" ? (
        <section aria-label="اختار المادة">
          <h2 className="text-base font-extrabold text-ink">اختار المادة اللي عايز تمتحن عليها</h2>
          {subjects.length === 0 ? (
            <p className="mt-3 rounded-panel border border-line bg-surface p-4 text-sm text-ink-soft">
              مفيش مواد متاحة لحسابك دلوقتي. جرّب بعد شوية أو كلّم مدرسك.
            </p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {subjects.map((item) => (
                <li key={item.subject}>
                  <button
                    type="button"
                    onClick={() => void chooseSubject(item.subject)}
                    className={`flex h-full w-full flex-col items-start gap-1 rounded-panel border p-4 text-start transition-colors ${
                      subject === item.subject
                        ? "border-sky-400 bg-sky-50"
                        : "border-line bg-surface hover:border-sky-300"
                    }`}
                  >
                    <span className="text-base font-extrabold text-ink">{item.subject}</span>
                    <span className="text-caption text-ink-muted">
                      {toArabicDigits(item.printable)} سؤال جاهز
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {step === "chapters" && subject ? (
        <section aria-label="اختار الفصول">
          <h2 className="text-base font-extrabold text-ink">فصول {subject}</h2>
          <p className="mt-1 text-sm text-ink-soft">
            اختار فصل أو أكثر، أو امتحن على المنهج بالكامل.
          </p>
          {busy ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> بنجيب الفصول…
            </p>
          ) : chapters === null ? (
            <div className="mt-4 rounded-panel border border-line bg-surface p-4">
              <p className="text-sm text-ink-soft">مقدرناش نجيب الفصول.</p>
              <button type="button" onClick={() => void chooseSubject(subject)} className="btn-student mt-3 px-4 py-2 text-sm">
                جرّب تاني
              </button>
            </div>
          ) : total === 0 ? (
            <div className="mt-4 rounded-panel border border-line bg-surface p-4">
              <p className="text-sm font-semibold text-ink">المادة دي لسه مفيهاش أسئلة جاهزة للاختبار.</p>
              <button type="button" onClick={() => setStep("subjects")} className="btn-student mt-3 px-4 py-2 text-sm">
                ارجع واختار مادة تانية
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={wholeSyllabus}
                onClick={() => { setWholeSyllabus(true); setPicked(new Set()); }}
                className={`mt-3 flex w-full items-center justify-between rounded-panel border p-4 text-start ${
                  wholeSyllabus ? "border-sky-400 bg-sky-50" : "border-line bg-surface hover:border-sky-300"
                }`}
              >
                <span className="font-extrabold text-ink">المنهج بالكامل</span>
                <span className="text-caption text-ink-muted">{toArabicDigits(total)} سؤال</span>
              </button>
              {chapters.length > 0 ? (
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {chapters.map((chapter) => {
                    const active = !wholeSyllabus && picked.has(chapter.topic);
                    return (
                      <li key={chapter.topic}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleChapter(chapter.topic)}
                          className={`flex h-full w-full items-center justify-between gap-2 rounded-panel border p-3.5 text-start ${
                            active ? "border-sky-400 bg-sky-50" : "border-line bg-surface hover:border-sky-300"
                          }`}
                        >
                          <span className="min-w-0 text-sm font-bold leading-6 text-ink">{chapter.topic}</span>
                          <span className="shrink-0 text-caption text-ink-muted">
                            {toArabicDigits(chapter.count)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-soft">
                  أسئلة المادة دي مش متقسمة فصول لسه، فالاختبار هيبقى على المنهج بالكامل.
                </p>
              )}
              {untopiced > 0 && chapters.length > 0 ? (
                <p className="mt-2 text-caption text-ink-muted">
                  وفيه {toArabicDigits(untopiced)} سؤال عام بيدخل في اختيار «المنهج بالكامل» بس.
                </p>
              ) : null}
            </>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setStep("subjects")} className="tap gap-1 rounded-pill border border-line bg-surface px-4 py-2 text-sm font-bold text-ink-soft">
              <ArrowRight size={16} aria-hidden="true" /> رجوع للمواد
            </button>
            <button
              type="button"
              disabled={busy || total === 0 || (!wholeSyllabus && picked.size === 0)}
              onClick={() => { setError(null); setStep("settings"); }}
              className="btn-student px-5 py-2.5 text-sm disabled:opacity-60"
            >
              كمّل للإعدادات
            </button>
          </div>
          {!wholeSyllabus && picked.size > 0 ? (
            <p className="text-caption text-ink-muted">
              اخترت {toArabicDigits(picked.size)} فصل — المتاح فيهم {toArabicDigits(available)} سؤال.
            </p>
          ) : null}
        </section>
      ) : null}

      {step === "settings" && subject ? (
        <section aria-label="إعدادات الاختبار">
          <h2 className="text-base font-extrabold text-ink">إعدادات اختبار {subject}</h2>
          <p className="mt-1 text-sm text-ink-soft">
            {wholeSyllabus
              ? "على المنهج بالكامل"
              : `على ${toArabicDigits(picked.size)} فصل اخترتهم`}{" "}
            — المتاح {toArabicDigits(available)} سؤال، والترتيب بيختلف في كل محاولة.
          </p>
          {available < 3 ? (
            <div className="mt-4 rounded-panel border border-line bg-surface p-4">
              <p className="text-sm font-semibold text-ink">
                اللي اخترته فيه {toArabicDigits(available)} سؤال بس، والاختبار محتاج ٣ على الأقل.
              </p>
              <button type="button" onClick={() => setStep("chapters")} className="btn-student mt-3 px-4 py-2 text-sm">
                ارجع وغيّر الفصول
              </button>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-3">
              <label className="text-sm font-bold text-ink">
                عدد الأسئلة
                <input
                  type="number"
                  min={3}
                  max={Math.min(20, available)}
                  value={count}
                  onChange={(event) => setCount(Number(event.target.value) || 10)}
                  className="mt-1 w-full rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
                />
                <span className="mt-1 block text-caption font-normal text-ink-muted">
                  أقصى عدد: {toArabicDigits(Math.min(20, available))}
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
                  <option value="30">٣٠ دقيقة</option>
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
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setStep("chapters")} className="tap gap-1 rounded-pill border border-line bg-surface px-4 py-2 text-sm font-bold text-ink-soft">
              <ArrowRight size={16} aria-hidden="true" /> رجوع للفصول
            </button>
            <button
              type="button"
              onClick={() => void startExam()}
              disabled={starting || available < 3}
              className="btn-student px-6 py-3 text-base disabled:opacity-60"
            >
              {starting ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <PlayCircle size={18} aria-hidden="true" />}
              {starting ? "بنجهّز الاختبار…" : "ابدأ الاختبار"}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
