"use client";

import "@/components/magic/magic.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import DemoIcon, { DemoExplorer, DemoSpinner } from "@/components/student/DemoIcon";
import { SubjectGlyph, subjectStyle } from "@/components/student/DemoBodies";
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
  initialSubject,
}: {
  subjects: { subject: string; printable: number }[];
  /** مادة جاية من البحث الفوري: بتفتح خطوة فصولها بس، بلا أسئلة. */
  initialSubject?: string;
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
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard" | "expert">("medium");
  const [diffLabel, setDiffLabel] = useState("متوسط");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chaptersSeq = useRef(0);

  // استرجاع اختيارات الطالب لو رجع للصفحة أو حدّثها قبل البدء.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("bank-wizard") ?? "null") as {
        subject?: string; wholeSyllabus?: boolean; picked?: string[];
        count?: number; minutes?: number | null; difficulty?: "easy" | "medium" | "hard" | "expert";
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
    const seq = ++chaptersSeq.current;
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
      if (seq !== chaptersSeq.current) return;
      if (!response.ok || !body?.chapters) {
        setError(body?.error ?? "مقدرناش نجيب فصول المادة دلوقتي.");
        return;
      }
      setChapters(body.chapters);
      setTotal(body.total ?? 0);
      setUntopiced(body.untopiced ?? 0);
      setPicked((current) => new Set([...current].filter((t) => body.chapters!.some((c) => c.topic === t))));
    } catch {
      if (seq === chaptersSeq.current) setError("مفيش اتصال. جرّب تاني.");
    } finally {
      if (seq === chaptersSeq.current) setBusy(false);
    }
  }

  const initialChosen = useRef(false);
  useEffect(() => {
    if (initialSubject && !initialChosen.current) {
      initialChosen.current = true;
      void chooseSubject(initialSubject);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubject]);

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
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        session_id?: string;
        mix?: { note?: string };
      } | null;
      if (!response.ok || !body?.session_id) {
        setError(body?.error ?? "مقدرناش نجهّز الاختبار دلوقتي.");
        return;
      }
      // تقرير الخلط الفعلي (صور/مستوى) بيظهر فوق الكويز نفسه.
      try {
        if (body.mix?.note) sessionStorage.setItem(`quiz-mix-${body.session_id}`, body.mix.note);
      } catch { /* التخزين مش متاح: الكويز بيكمل عادي */ }
      router.push(`/student/quiz/${body.session_id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setStarting(false);
    }
  }

  const steps = [
    { label: "اختر المادة والفصل", sub: "حدد ما ستتدرب عليه" },
    { label: "الإعدادات", sub: "العدد والوقت والمستوى" },
    { label: "الاختبار", sub: "أسئلة واحدة تلو الأخرى" },
    { label: "النتيجة والشرح", sub: "راجع أخطاءك وتعلّم منها" },
  ];
  const stepIndex = step === "subjects" ? 0 : step === "chapters" ? 1 : 2;

  return (
    <div className="content-print-guard">
      <div className="crumbs">
        <span>بنك الأسئلة</span>
        <span className="arr">←</span>
        <b>إنشاء اختبار جديد</b>
        {subject ? (
          <>
            <span className="arr">←</span>
            <button type="button" onClick={() => setStep("chapters")}>{subject}</button>
          </>
        ) : null}
        {!wholeSyllabus && picked.size > 0 ? (
          <>
            <span className="arr">←</span>
            <b>{toArabicDigits(picked.size)} فصل</b>
          </>
        ) : null}
      </div>
      <section className="bank-hero">
        <div>
          <h1>
            جهّز اختبارك، <span className="hl">خطوة بخطوة</span>
          </h1>
          <p>اختر المادة والفصل، اضبط الإعدادات، ثم ابدأ — لن تظهر الأسئلة إلا بعد أن تضغط ابدأ الاختبار.</p>
        </div>
        <div className="explorer-box">
          <DemoExplorer width={340} />
        </div>
      </section>
      <div className="stepper" aria-label="خطوات إعداد الاختبار">
        {steps.map((item, i) => {
          const active = step === "settings" ? 2 : 1;
          return (
            <span key={item.label} style={{ display: "contents" }}>
              {i ? <span className={`sline${i < active ? " done" : ""}`} /> : null}
              <span className={`stp${i + 1 === active ? " on" : i + 1 < active ? " done" : ""}`}>
                <span className="sdot">{i + 1}</span>
                <b>{item.label}</b>
                <span>{item.sub}</span>
              </span>
            </span>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="warn-strip">
          {error}
        </p>
      ) : null}

      {step === "subjects" ? (
        <section className="card" aria-label="اختار المادة">
          <div className="card-head">
            <div>
              <h3>اختر المادة</h3>
              <p className="card-sub">
                <span className="num">{subjects.length}</span> مواد • اختر مادة واحدة للبدء
              </p>
            </div>
            <Link href="/student/material" className="link" style={{ textDecoration: "none" }}>
              عرض كل المواد <DemoIcon name="arrow" />
            </Link>
          </div>
          {subjects.length === 0 ? (
            <div className="empty">
              <p className="text-sm font-semibold text-ink">مفيش مواد متاحة لحسابك دلوقتي</p>
              <p className="text-sm leading-7">جرّب بعد شوية أو كلّم مدرسك.</p>
            </div>
          ) : (
            <div className="tiles">
              {subjects.map((item, index) => (
                <button
                  key={item.subject}
                  type="button"
                  onClick={() => void chooseSubject(item.subject)}
                  aria-pressed={subject === item.subject}
                  className={`tile nz-magic-spot${subject === item.subject ? " on" : ""}`}
                >
                  <span className="tick"><DemoIcon name="check" /></span>
                  <span
                    className="tic"
                    style={{ background: subjectStyle(item.subject).color, color: "#fff" }}
                  >
                    <SubjectGlyph name={item.subject} />
                  </span>
                  <b>{item.subject}</b>
                  <span className="tsub num">
                    {item.printable > 0 ? `${toArabicDigits(item.printable)} سؤال جاهز` : "الأسئلة جاية قريبًا"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {step === "subjects" ? (
        <section className="card mt">
          <h3>ماذا سيحدث بعد البدء؟</h3>
          <div className="grid g4" style={{ marginTop: ".9rem" }}>
            {(
              [
                ["doc", "أسئلة متتابعة", "سؤال واحد في كل مرة"],
                ["clock", "تقدم دقيق", "شريط تقدم ووقت متبقٍ"],
                ["bars", "نتيجة فورية", "درجتك وملخص أدائك"],
                ["spark", "شرح الأخطاء", "فهم سبب كل إجابة"],
              ] as const
            ).map(([icon, title, sub]) => (
              <div key={title} style={{ textAlign: "center" }}>
                <span
                  className="h-ic"
                  style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)", width: 54, height: 54, borderRadius: "50%", display: "grid", placeItems: "center", margin: "0 auto .45rem" }}
                >
                  <DemoIcon name={icon} />
                </span>
                <b style={{ display: "block", fontSize: ".92rem" }}>{title}</b>
                <span className="small muted">{sub}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {step === "chapters" && subject ? (
        <section className="card" aria-label="اختار الفصول">
          <div className="card-head">
            <div>
              <h3>اختر الفصل — {subject}</h3>
              <p className="card-sub">
                {wholeSyllabus ? "المنهج بالكامل" : picked.size ? `اخترت ${toArabicDigits(picked.size)} فصل` : "لم يُختر بعد"} — اختار فصل أو أكثر، أو امتحن على المنهج بالكامل.
              </p>
            </div>
            <button type="button" className="link" onClick={() => setStep("subjects")}>تغيير المادة</button>
          </div>
          {busy ? (
            <div className="mt-4 space-y-2" aria-busy="true" aria-live="polite">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton h-14 w-full" />
              ))}
              <span className="sr-only">بنجيب الفصول…</span>
            </div>
          ) : chapters === null ? (
            <div className="empty">
              <p className="text-sm font-semibold text-ink">مقدرناش نجيب الفصول</p>
              <button type="button" onClick={() => void chooseSubject(subject)} className="btn sm">
                جرّب تاني
              </button>
            </div>
          ) : total === 0 ? (
            <div className="empty">
              <p className="text-sm font-semibold text-ink">المادة دي لسه مفيهاش أسئلة جاهزة للاختبار</p>
              <button type="button" onClick={() => setStep("subjects")} className="btn sm">
                ارجع واختار مادة تانية
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={wholeSyllabus}
                onClick={() => { setWholeSyllabus(true); setPicked(new Set()); }}
                data-state={wholeSyllabus ? "selected" : undefined}
                className={`ch-row${wholeSyllabus ? " on" : ""}`}
              >
                <span className="radio">{wholeSyllabus ? <DemoIcon name="check" /> : null}</span>
                <b>المنهج بالكامل</b>
                <span className="end"><span className="pill blue num">{toArabicDigits(total)} سؤال</span></span>
              </button>
              {chapters.length > 0 ? (
                <div>
                  {chapters.map((chapter) => {
                    const active = !wholeSyllabus && picked.has(chapter.topic);
                    return (
                      <button
                        key={chapter.topic}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleChapter(chapter.topic)}
                        className={`ch-row${active ? " on" : ""}`}
                      >
                        <span className="radio">{active ? <DemoIcon name="check" /> : null}</span>
                        <b>{chapter.topic}</b>
                        <span className="end">
                          <span className="num">{toArabicDigits(chapter.count)} سؤال</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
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
            <button type="button" onClick={() => setStep("subjects")} className="btn line sm">
              <DemoIcon name="arrow-right" size={16} /> رجوع للمواد
            </button>
            <button
              type="button"
              disabled={busy || total === 0 || (!wholeSyllabus && picked.size === 0)}
              onClick={() => { setError(null); setStep("settings"); }}
              className="btn sm"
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
          {available < 3 ? (
            <div className="empty">
              <p className="text-sm font-semibold text-ink">
                اللي اخترته فيه {toArabicDigits(available)} سؤال بس، والاختبار محتاج ٣ على الأقل.
              </p>
              <button type="button" onClick={() => setStep("chapters")} className="btn sm">
                ارجع وغيّر الفصول
              </button>
            </div>
          ) : (
            <div className="bank-grid">
              <div className="bank-main">
                <section className="card">
                  <div className="card-head">
                    <span className="h-ic" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
                      <DemoIcon name="sliders" />
                    </span>
                    <div>
                      <h3>إعدادات الاختبار</h3>
                      <p className="card-sub">
                        {subject} — {wholeSyllabus ? "المنهج بالكامل" : `${toArabicDigits(picked.size)} فصل`}
                      </p>
                    </div>
                    <button type="button" className="link" onClick={() => setStep("subjects")}>
                      إعادة تعيين
                    </button>
                  </div>
                  <div className="set-row">
                    <span className="lbl">نوع الأسئلة</span>
                    <div className="chips">
                      <button type="button" className="chip on">اختيار من متعدد</button>
                      <button type="button" className="chip" disabled title="في النسخة الحقيقية">صح / خطأ — قريبًا</button>
                      <button type="button" className="chip" disabled title="في النسخة الحقيقية">مقالية — قريبًا</button>
                    </div>
                  </div>
                  <div className="set-row">
                    <span className="lbl">عدد الأسئلة</span>
                    <div className="chips">
                      {[5, 10, 15, 20, 30].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`chip${count === n ? " on" : ""}`}
                          disabled={n > available || n > 20}
                          title={n > 20 ? "أقصى عدد في الاختبار 20 سؤال" : n > available ? `المتاح ${toArabicDigits(available)} سؤال` : undefined}
                          onClick={() => setCount(n)}
                        >
                          <span className="num">{n}</span>
                        </button>
                      ))}
                    </div>
                    <p className="small muted" style={{ marginTop: ".4rem" }}>
                      المتاح فعليًا: <b className="num">{toArabicDigits(available)}</b> سؤال، وأقصى عدد في الاختبار {toArabicDigits(Math.min(20, available))}.
                    </p>
                  </div>
                  <div className="set-row">
                    <span className="lbl">مستوى الصعوبة</span>
                    <div className="chips">
                      {(
                        [
                          ["easy", "سهل"],
                          ["medium", "متوسط"],
                          ["hard", "صعب"],
                          ["expert", "متفوق"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={label}
                          type="button"
                          className={`chip${diffLabel === label ? " on" : ""}`}
                          aria-pressed={diffLabel === label}
                          onClick={() => {
                            setDifficulty(value);
                            setDiffLabel(label);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="small muted" style={{ marginTop: ".4rem" }}>
                      الأسئلة عشوائية نص وصور: ٢٥٪ منها بصور بقدر توفرها في الفصول المختارة، ومتدرجة من الأسهل للأصعب حسب المستوى. النسبة الفعلية بتظهر فوق الاختبار.
                    </p>
                  </div>
                  <div className="set-row">
                    <span className="lbl">الوقت</span>
                    <div className="chips">
                      <button
                        type="button"
                        className={`chip${minutes === null ? " on" : ""}`}
                        onClick={() => setMinutes(null)}
                      >
                        بدون وقت
                      </button>
                      {[5, 10, 15, 20, 30].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`chip${minutes === n ? " on" : ""}`}
                          onClick={() => setMinutes(n)}
                        >
                          <span className="num">{n}</span> دقيقة
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="row-item" style={{ padding: ".4rem 0" }}>
                    <div>
                      <b>
                        <DemoIcon name="clock" /> مؤقّت للاختبار
                      </b>
                      <span className="sub">زي لجنة الامتحان بالظبط</span>
                    </div>
                    <span className="end">
                      <button
                        type="button"
                        className={`switch${minutes !== null ? " on" : ""}`}
                        aria-label="المؤقت"
                        aria-pressed={minutes !== null}
                        onClick={() => setMinutes(minutes === null ? 10 : null)}
                      />
                    </span>
                  </div>
                  <div className="sum-strip">
                    <div>
                      <b>{diffLabel}</b>
                      <span>المستوى</span>
                    </div>
                    <div>
                      <b className="num">{Math.max(3, Math.min(20, Math.min(count, available || count)))} سؤالًا</b>
                      <span>العدد</span>
                    </div>
                    <div>
                      <b className="num">{minutes === null ? "بدون وقت" : `${minutes} دقيقة`}</b>
                      <span>الوقت</span>
                    </div>
                  </div>
                </section>
              </div>
              <div className="bank-main">
                <section className="start-card">
                  <h3>جاهز؟ ابدأ الاختبار</h3>
                  <p>ستظهر الأسئلة تباعًا، والشرح يظهر بعد تأكيد كل إجابة. نتيجتك الكاملة بعد الإنهاء.</p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void startExam()}
                    disabled={starting || available < 3}
                  >
                    {starting ? (
                      <DemoSpinner size={20} />
                    ) : (
                      <DemoIcon name="play" />
                    )}{" "}
                    {starting ? "بنجهّز الاختبار…" : "ابدأ الاختبار"}
                  </button>
                  <div className="foot">
                    <DemoIcon name="shield" /> بدون أسئلة قبل البدء • ترتيب عشوائي جديد كل مرة
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ marginTop: ".8rem", background: "rgba(255,255,255,.14)", color: "#fff", borderColor: "rgba(255,255,255,.35)" }}
                    onClick={() => setStep("chapters")}
                  >
                    رجوع للفصول
                  </button>
                </section>
                <section className="no-q">
                  <DemoIcon name="eye" />
                  <h4>لا توجد أسئلة معروضة الآن</h4>
                  <p className="small">
                    لن تظهر أي أسئلة حتى تضغط «ابدأ الاختبار». هنا ستظهر النتيجة والشرح المفصل لكل خطأ بعد الإنهاء.
                  </p>
                  <span className="pill grey" style={{ marginTop: ".6rem" }}>
                    <DemoIcon name="lock" /> معاينة مخفية قبل البدء
                  </span>
                </section>
              </div>
            </div>
          )}
        </section>
      ) : null}

    </div>
  );
}
