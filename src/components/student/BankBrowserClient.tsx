"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowRight, Check, ChevronLeft, Layers, Loader2, PlayCircle } from "lucide-react";
import { cn, toArabicDigits } from "@/lib/utils";

interface SubjectOption {
  subject: string;
  printable: number;
}

interface LessonOption {
  key: string;
  label: string;
  count: number;
}

/**
 * بنك الأسئلة: مادة ← فصول ← إعدادات ← امتحان.
 *
 * القاعدة اللي بتحكم الشاشة: **مفيش سؤال بيتحمّل قبل «ابدأ الامتحان»**.
 * الشاشة دي مابتطلبش أي سؤال من السيرفر؛ بتطلب قايمة الفصول (أسماء وأعداد)
 * بس، والأسئلة بتتولد جوّه جلسة امتحان لما الطالب يدوس ابدأ. إخفاء الأسئلة
 * بـCSS مش إخفاء — البيانات كانت بتوصل للمتصفح قبل كده.
 *
 * الخطوات محفوظة في الـURL (`?subject=…&lessons=…`)، فالرجوع في المتصفح
 * بيرجّع خطوة لورا بالاختيارات اللي كانت متظبطة، مش للصفحة الرئيسية.
 */
export default function BankBrowserClient({ subjects }: { subjects: SubjectOption[] }) {
  const router = useRouter();
  const params = useSearchParams();

  const subject = params.get("subject") ?? "";
  const lessonsParam = params.get("lessons") ?? "";
  const step: "subject" | "lessons" | "settings" = !subject
    ? "subject"
    : !lessonsParam
      ? "lessons"
      : "settings";

  const [lessons, setLessons] = useState<LessonOption[] | null>(null);
  const [unassigned, setUnassigned] = useState(0);
  const [loadingLessons, setLoadingLessons] = useState(false);
  const [lessonsError, setLessonsError] = useState<string | null>(null);
  // الاختيار متعدد: الطالب يقدر ياخد فصل أو أكتر. «المنهج كامل» اختيار لوحده.
  const [picked, setPicked] = useState<string[]>([]);
  const [wholeCurriculum, setWholeCurriculum] = useState(false);

  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState<number | null>(10);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const subjectCount = subjects.find((item) => item.subject === subject)?.printable ?? 0;

  useEffect(() => {
    if (step !== "lessons" || !subject) return;
    // الاختيارات اللي جاية من الـURL بتترجع زي ما هي لما الطالب يرجع خطوة.
    const fromUrl = lessonsParam ? lessonsParam.split(",").filter(Boolean) : [];
    setWholeCurriculum(fromUrl.includes("all"));
    setPicked(fromUrl.filter((key) => key !== "all"));
  }, [step, subject, lessonsParam]);

  useEffect(() => {
    if (step === "subject" || !subject) return;
    let alive = true;
    setLoadingLessons(true);
    setLessonsError(null);
    void (async () => {
      try {
        const response = await fetch(`/api/student/bank/lessons?subject=${encodeURIComponent(subject)}`);
        const body = (await response.json().catch(() => null)) as
          | { error?: string; lessons?: LessonOption[]; unassigned?: number }
          | null;
        if (!alive) return;
        if (!response.ok || !body?.lessons) {
          setLessonsError(body?.error ?? "مقدرناش نجيب فصول المادة دي.");
          return;
        }
        setLessons(body.lessons);
        setUnassigned(body.unassigned ?? 0);
      } catch {
        if (alive) setLessonsError("مفيش اتصال. جرّب تاني.");
      } finally {
        if (alive) setLoadingLessons(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [step, subject]);

  const selectedCount = useMemo(() => {
    if (wholeCurriculum) return subjectCount;
    if (!lessons) return 0;
    return lessons
      .filter((lesson) => picked.includes(lesson.key))
      .reduce((sum, lesson) => sum + lesson.count, 0);
  }, [wholeCurriculum, lessons, picked, subjectCount]);

  const available = Math.max(0, selectedCount);
  const maxQuestions = Math.min(20, available);
  const canStart = available >= 3 && !starting;

  useEffect(() => {
    // العدد المطلوب ميقعدش أعلى من المتاح بعد ما الطالب يقلّل الفصول.
    if (maxQuestions >= 3) setCount((current) => Math.min(Math.max(3, current), maxQuestions));
  }, [maxQuestions]);

  const go = useCallback(
    (next: string) => {
      router.push(next);
    },
    [router]
  );

  function toggleLesson(key: string) {
    setWholeCurriculum(false);
    setPicked((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  }

  function goToSettings() {
    if (!subject) return;
    const value = wholeCurriculum || picked.length === 0 ? "all" : picked.join(",");
    go(`/student/bank?subject=${encodeURIComponent(subject)}&lessons=${encodeURIComponent(value)}`);
  }

  async function start() {
    if (!subject || starting) return;
    setStarting(true);
    setStartError(null);
    try {
      const response = await fetch("/api/student/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          lesson_keys: wholeCurriculum ? undefined : picked,
          num_questions: Math.max(3, Math.min(maxQuestions, count)),
          time_limit_minutes: minutes,
          difficulty,
          source: "bank",
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; session_id?: string } | null;
      if (!response.ok || !body?.session_id) {
        setStartError(body?.error ?? "مقدرناش نجهّز الامتحان دلوقتي. جرّب تاني.");
        return;
      }
      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setStartError("مفيش اتصال. جرّب تاني.");
    } finally {
      setStarting(false);
    }
  }

  // ===== الخطوة ١: المادة =====
  if (step === "subject") {
    if (subjects.length === 0) {
      return (
        <div className="card p-6 text-center">
          <p className="text-2xl" aria-hidden="true">📚</p>
          <p className="mt-2 text-sm font-bold text-ink">مفيش مواد فيها أسئلة جاهزة دلوقتي</p>
          <p className="mt-1 text-caption leading-6 text-ink-muted">
            الأسئلة بتتنزّل كل يوم. جرّب تاني بعد شوية، أو ابدأ كويز من ملفك من «موادي».
          </p>
          <Link href="/student" className="btn-secondary mt-4 px-5 py-2.5">
            رجوع للوحة
          </Link>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        <p className="text-sm font-bold text-ink">اختار المادة</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {subjects.map((item) => (
            <li key={item.subject}>
              <button
                type="button"
                onClick={() => go(`/student/bank?subject=${encodeURIComponent(item.subject)}`)}
                className="card card-hover flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{item.subject}</span>
                  <span className="mt-0.5 block text-caption text-ink-muted">
                    {toArabicDigits(item.printable)} سؤال جاهز
                  </span>
                </span>
                <ChevronLeft size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // ===== الخطوة ٢: الفصول =====
  if (step === "lessons") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-ink">{subject} — اختار الفصول</p>
          <button
            type="button"
            onClick={() => go("/student/bank")}
            className="tap rounded-pill border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink-soft"
          >
            تغيير المادة
          </button>
        </div>

        {loadingLessons ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> بنجيب الفصول…
          </p>
        ) : null}

        {lessonsError ? (
          <p role="alert" className="flex items-start gap-2 rounded-panel border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{lessonsError}</span>
          </p>
        ) : null}

        {!loadingLessons && !lessonsError && lessons && lessons.length === 0 ? (
          <div className="card p-6 text-center">
            <p className="text-2xl" aria-hidden="true">🕗</p>
            <p className="mt-2 text-sm font-bold text-ink">أسئلة {subject} لسه بتتضاف</p>
            <p className="mt-1 text-caption leading-6 text-ink-muted">
              المادة موجودة في بنكنا، بس مفيش سؤال كامل فيها دلوقتي. اختار مادة تانية.
            </p>
            <button type="button" onClick={() => go("/student/bank")} className="btn-secondary mt-4 px-5 py-2.5">
              رجوع للمواد
            </button>
          </div>
        ) : null}

        {lessons && lessons.length > 0 ? (
          <>
            <button
              type="button"
              onClick={() => {
                setWholeCurriculum(true);
                setPicked([]);
              }}
              aria-pressed={wholeCurriculum}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-control border px-4 py-3 text-start",
                wholeCurriculum ? "border-sky-500 bg-sky-50" : "border-line bg-white hover:bg-surface-muted"
              )}
            >
              <span className="flex items-center gap-2">
                <Layers size={16} className="text-sky-700" aria-hidden="true" />
                <span className="text-sm font-bold text-ink">المنهج كامل</span>
              </span>
              <span className="flex items-center gap-2 text-caption text-ink-muted">
                {toArabicDigits(subjectCount)} سؤال
                {wholeCurriculum ? <Check size={16} className="text-sky-700" aria-hidden="true" /> : null}
              </span>
            </button>

            <ul className="grid gap-2 sm:grid-cols-2">
              {lessons.map((lesson) => {
                const active = picked.includes(lesson.key);
                return (
                  <li key={lesson.key}>
                    <button
                      type="button"
                      onClick={() => toggleLesson(lesson.key)}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-control border px-3 py-2.5 text-start",
                        active ? "border-sky-500 bg-sky-50" : "border-line bg-white hover:bg-surface-muted"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink">{lesson.label}</span>
                        <span className="block text-caption text-ink-muted">
                          {toArabicDigits(lesson.count)} سؤال
                        </span>
                      </span>
                      {active ? <Check size={16} className="shrink-0 text-sky-700" aria-hidden="true" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>

            {unassigned > 0 ? (
              <p className="text-caption text-ink-muted">
                فيه {toArabicDigits(unassigned)} سؤال في المادة دي مش متسجل على فصل، بيظهر في «المنهج كامل» بس.
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => go("/student/bank")}
                className="btn-secondary px-4 py-2"
              >
                <ArrowRight size={15} aria-hidden="true" />
                رجوع
              </button>
              <button
                type="button"
                onClick={goToSettings}
                disabled={!wholeCurriculum && picked.length === 0}
                className="btn-student px-5 py-2 disabled:opacity-60"
              >
                التالي
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // ===== الخطوة ٣: إعدادات الامتحان =====
  const selectedLessons = lessons?.filter((lesson) => picked.includes(lesson.key)) ?? [];
  const selectionLabel = wholeCurriculum
    ? "المنهج كامل"
    : selectedLessons.length > 0
      ? selectedLessons.map((lesson) => lesson.label).join(" · ")
      : "الفصول المختارة";

  return (
    <div className="space-y-3">
      <div className="card p-4">
        <p className="text-caption text-ink-muted">{subject}</p>
        <p className="mt-1 text-sm font-bold text-ink">{selectionLabel}</p>
        <p className="mt-1 text-caption text-ink-muted">
          {toArabicDigits(available)} سؤال متاح في اختيارك
        </p>
      </div>

      {available < 3 ? (
        <div className="card p-5 text-center">
          <p className="text-sm font-bold text-ink">الاختيار ده فيه {toArabicDigits(available)} سؤال بس</p>
          <p className="mt-1 text-caption leading-6 text-ink-muted">
            أقل عدد للامتحان ٣ أسئلة. زوّد فصل تاني، أو اختار «المنهج كامل».
          </p>
          <button
            type="button"
            onClick={() => go(`/student/bank?subject=${encodeURIComponent(subject)}`)}
            className="btn-secondary mt-4 px-5 py-2.5"
          >
            رجوع للفصول
          </button>
        </div>
      ) : (
        <>
          <div className="card grid gap-3 p-4 sm:grid-cols-3">
            <label className="text-sm font-bold text-ink">
              عدد الأسئلة
              <input
                type="number"
                min={3}
                max={maxQuestions}
                value={count}
                onChange={(event) => setCount(Number(event.target.value) || 10)}
                className="mt-1 w-full rounded-control border border-line bg-white px-3 py-2 text-sm font-bold text-ink"
              />
              <span className="mt-1 block text-caption font-normal text-ink-muted">
                من ٣ لـ{toArabicDigits(maxQuestions)}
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
          </div>

          <p className="text-caption leading-6 text-ink-muted">
            الأسئلة بتظهر بعد ما تدوس ابدأ. ترتيبها عشوائي في كل امتحان، وثابت جوّه الامتحان الواحد.
          </p>

          {startError ? (
            <p role="alert" className="flex items-start gap-2 rounded-panel border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{startError}</span>
            </p>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => go(`/student/bank?subject=${encodeURIComponent(subject)}`)}
              className="btn-secondary px-4 py-2"
            >
              <ArrowRight size={15} aria-hidden="true" />
              رجوع
            </button>
            <button
              type="button"
              onClick={() => void start()}
              disabled={!canStart}
              className="btn-student px-6 py-2.5 disabled:opacity-60"
            >
              {starting ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <PlayCircle size={16} aria-hidden="true" />
              )}
              {starting ? "بنجهّز الأسئلة…" : "ابدأ الامتحان"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
