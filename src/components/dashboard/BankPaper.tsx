"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useState } from "react";
import { bidiText } from "@/lib/bidi";
import { latexFaithful } from "@/lib/question-bank-paper";
import { MathText } from "@/lib/latex";
import { SUBJECTS as CANONICAL_SUBJECTS } from "@/config/subjects";
import { EmptyState, SectionCard } from "@/components/dashboard/TeacherUI";
import {
  ANSWER_SHEET_PROVENANCE_LINE,
  answerProvenance,
  hasDerivedAnswers,
} from "@/lib/answer-provenance";

/** جزء من سؤال متعدد الأجزاء. اختيارات الجزء نفسه بتتطبع تحته. */
interface PaperPart {
  n?: number;
  stem?: string;
  stem_latex?: string | null;
  answer?: string;
  options?: unknown[] | null;
}

interface PaperQuestion {
  id: string;
  question: string;
  options: unknown;
  passage?: string | null;
  passage_id?: string | null;
  stem_latex?: string | null;
  options_latex?: unknown;
  parts?: PaperPart[] | null;
  answer: string | null;
  /** كل الأحرف اللي بتتحسب صح في صف اختياراته متطابقة نصًا. */
  accepted_indices?: number[] | null;
  marks: number;
  format: string;
  lesson_key: string | null;
  has_figure: boolean;
  figures?: { url: string; page: number | null; w: number | null; h: number | null }[];
  carries_question?: boolean | null;
  answer_status: string;
  check_status?: string | null;
  source: string | null;
  source_url: string | null;
  source_page: number | null;
}

interface PaperVariantQuestion {
  id: string;
  question: string;
  answer: string | null;
  correctIndex: number | null;
  marks: number;
  format: string;
  answer_status: string;
  check_status?: string | null;
  source: string | null;
  source_page: number | null;
  options: unknown;
  passage?: string | null;
  passage_id?: string | null;
  stem_latex?: string | null;
  options_latex?: unknown;
  parts?: PaperPart[] | null;
  figures?: { url: string; page: number | null; w: number | null; h: number | null }[];
  carries_question?: boolean | null;
  changed: boolean;
  reason: string | null;
}

interface PaperVariant {
  index: number;
  label: string;
  factor: number;
  changedCount: number;
  unchanged: { id: string; reason: string }[];
  questions: PaperVariantQuestion[];
}

interface PaperResponse {
  ok?: boolean;
  error?: string;
  questions?: PaperQuestion[];
  count?: number;
  total_marks?: number;
  shortfall?: { message: string; missingQuestions: number; missingMarks: number } | null;
  variants?: PaperVariant[];
  skipped?: { id: string; reason: string }[];
  /** خلط الورقة الفعلي: نسبة الصور وتوزيع المستوى زي ما طلعوا. */
  mix?: { note: string; imagePercent: number; imageShortfall: boolean };
  selections?: string[];
}

type StageKey = "primary" | "prep" | "secondary";

const STAGES: { key: StageKey; label: string }[] = [
  { key: "primary", label: "المرحلة الابتدائية" },
  { key: "prep", label: "المرحلة الإعدادية" },
  { key: "secondary", label: "المرحلة الثانوية" },
];

/** حروف الاختيارات زي ما بتتطبع: أ ب ج د (مش أ ؤ إ ئ). */
const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

const SUBJECTS: string[] = [...CANONICAL_SUBJECTS];

interface PaperLessonItem {
  id: string;
  label: string;
  count: number;
  topics: string[];
  lessonKeys: string[];
}

/**
 * ورقة من بنك الأسئلة.
 *
 * الورقة بتتجمّع من البنك، مش بتتولّد. المدرس بيختار المادة والدرس والعدد
 * والدرجة، والبنك بيرد بأسئلة موجودة أو بيقول بالنص إنه مش كفاية.
 * ورقة الإجابة فيها وسم لكل إجابة: رسمية ولا مستخرجة.
 */
export default function BankPaper({
  lockedSubject,
  generatorMode = false,
  buildLabel,
}: {
  /** مادة المدرس من جلسته: في المولّد والورقة مفيش اختيار مادة تانية. */
  lockedSubject?: string;
  generatorMode?: boolean;
  buildLabel?: string;
} = {}) {
  const [stage, setStage] = useState<StageKey>("secondary");
  const [subject, setSubject] = useState(lockedSubject ?? SUBJECTS[0]);
  const [grade, setGrade] = useState(3);
  const [system, setSystem] = useState("general");
  const [track, setTrack] = useState("");
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [lessonSearch, setLessonSearch] = useState("");
  const [freeText, setFreeText] = useState("");
  const [interpreted, setInterpreted] = useState<{
    understood: string;
    matched: PaperLessonItem[];
    total_available: number;
  } | null>(null);
  const [interpreting, setInterpreting] = useState(false);
  // مفاتيح الدروس الموجودة فعلًا في المادة المختارة. القايمة دي بتحوّل خانة
  // الدرس من نص حر لازم المدرس يحفظ مفتاحه بالحرف، لقايمة يختار منها؛ ولو
  // القايمة رجعت فاضية بنسيب الخانة نص حر زي ما كانت، فالسلوك القديم شغال.
  // العدد بيتخزّن كنص زي ما المدرس كتبه، والرقم بيتحسب منه. قبل كده كان
  // setCount(Number(value) || 1) على حقل متحكّم فيه: مسح الخانة كان بيرجّعها
  // 1 فورًا، فمدرس بيمسح ويكتب 5 كان بياخد 15 - والورقة تطلع خمساشر سؤال
  // وهو طالب خمسة، والغلط يبان عليه هو مش على الشاشة.
  const [countText, setCountText] = useState("10");
  const count = Number(countText) || 0;
  const [totalMarks, setTotalMarks] = useState(10);
  // الأشكال مفتوحة افتراضيًا (قرار المالك، 20 ديسمبر): الورقة بتطبع الشكل مقصوص
  // من صفحة المصدر زي ما هو، والمدرس بيقفل الخيار لو مش عايزه. الافتراضي المقفول
  // كان بيحرم الورقة من كل سؤال شكله هو نص السؤال، من غير ما حد يختار كده.
  const [allowFigures, setAllowFigures] = useState(true);
  const [format, setFormat] = useState("all");
  // مستوى الصعوبة اللي المدرس يحدده؛ «الكل» بلا حصص نطاق. نسبة
  // الصور ٢٥٪ بتتطبق طول ما الأشكال مسموحة، والفعلي بيظهر بعد البناء.
  const [difficulty, setDifficulty] = useState("all");
  const [officialOnly, setOfficialOnly] = useState(false);
  const [variantCount, setVariantCount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaperResponse | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  // العدّاد اللي جنب «عدد الأسئلة»: كام سؤال يقدر يطبع فعلًا، وكام مستني شكل.
  const [lessons, setLessons] = useState<PaperLessonItem[]>([]);
  const [availability, setAvailability] = useState<{
    printable: number;
    figure_waiting: number;
    blocked_symbols: number;
    blocked_latex: number;
    blocked_options: number;
    blocked_figure_text: number;
    blocked_other: number;
    total_in_bank: number;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const lessonParams = new URLSearchParams({ subject });
        if (generatorMode) {
          lessonParams.set("generator_mode", "1");
          lessonParams.set("grade", String(grade));
          lessonParams.set("system", system);
          if (track) lessonParams.set("track", track);
        }
        const response = await fetch(`/api/teacher/bank/lessons?${lessonParams.toString()}`);
        if (!response.ok) throw new Error("lessons");
        const payload = (await response.json()) as { lessons?: PaperLessonItem[] };
        if (!alive) return;
        const list = Array.isArray(payload.lessons) ? payload.lessons : [];
        setLessons(list);
        setSelectedLessonIds((current) =>
          current.filter((id) => list.some((item) => item.id === id))
        );
      } catch {
        if (alive) setLessons([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [subject, generatorMode, grade, system, track]);

  const selectedLessons = lessons.filter((item) => selectedLessonIds.includes(item.id));
  const selectedTopics = [...new Set(selectedLessons.flatMap((item) => item.topics))];
  const selectedLessonKeys = [...new Set(selectedLessons.flatMap((item) => item.lessonKeys))];
  const selectedKey = selectedLessonIds.join("|");

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams({ subject });
    if (generatorMode) {
      params.set("generator_mode", "1");
      params.set("grade", String(grade));
      params.set("system", system);
      if (track) params.set("track", track);
    }
    const topics = [...new Set(
      lessons.filter((item) => selectedKey.split("|").includes(item.id)).flatMap((item) => item.topics)
    )];
    const keys = [...new Set(
      lessons.filter((item) => selectedKey.split("|").includes(item.id)).flatMap((item) => item.lessonKeys)
    )];
    if (topics.length) params.set("selection_topics", JSON.stringify(topics));
    if (keys.length) params.set("selection_lesson_keys", JSON.stringify(keys));
    if (format !== "all") params.set("format", format);
    if (officialOnly) params.set("official_only", "1");
    // العدّاد يتبع الخانة: الأشكال مفتوحة افتراضيًا، فالرقم اللي بيتقال لازم
    // يكون رقم الورقة اللي هتطلع، مش رقم الورقة والأشكال مقفولة.
    if (allowFigures) params.set("allow_figures", "1");
    void (async () => {
      try {
        const response = await fetch(`/api/teacher/bank/paper?${params.toString()}`);
        if (!response.ok) {
          if (alive) setAvailability(null);
          return;
        }
        const body = (await response.json()) as {
          printable?: number;
          figure_waiting?: number;
          blocked_symbols?: number;
          blocked_latex?: number;
          blocked_options?: number;
          blocked_figure_text?: number;
          blocked_other?: number;
          total_in_bank?: number;
        };
        if (!alive) return;
        setAvailability({
          printable: body.printable ?? 0,
          figure_waiting: body.figure_waiting ?? 0,
          blocked_symbols: body.blocked_symbols ?? 0,
          blocked_latex: body.blocked_latex ?? 0,
          blocked_options: body.blocked_options ?? 0,
          blocked_figure_text: body.blocked_figure_text ?? 0,
          blocked_other: body.blocked_other ?? 0,
          total_in_bank: body.total_in_bank ?? 0,
        });
      } catch {
        if (alive) setAvailability(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [subject, selectedKey, lessons, format, officialOnly, allowFigures, generatorMode, grade, system, track]);

  async function interpretFreeText() {
    if (!freeText.trim()) return;
    setInterpreting(true);
    setError(null);
    try {
      const response = await fetch("/api/teacher/bank/lessons/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          text: freeText.trim(),
          grade,
          system,
          track: track || null,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        understood?: string;
        matched?: PaperLessonItem[];
        total_available?: number;
      };
      if (!response.ok || data.error) {
        setError(data.error ?? "مقدرناش نفهم الطلب. جرّب تاني.");
        return;
      }
      setInterpreted({
        understood: data.understood ?? "",
        matched: data.matched ?? [],
        total_available: data.total_available ?? 0,
      });
    } catch {
      setError("الشبكة قطعت ومقدرناش نفهم الطلب.");
    } finally {
      setInterpreting(false);
    }
  }

  async function buildPaper() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/teacher/bank/paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          lesson_key: null,
          source_book: null,
          selections: selectedLessons.map((item) => ({
            label: item.label,
            topics: item.topics,
            lesson_keys: item.lessonKeys,
          })),
          count: Math.min(60, Math.max(1, count)),
          total_marks: totalMarks,
          allow_figures: allowFigures,
          format: format === "all" ? null : format,
          official_only: officialOnly,
          difficulty: difficulty === "all" ? null : difficulty,
          variants: variantCount,
          generator_mode: generatorMode,
          grade: generatorMode ? grade : null,
          system: generatorMode ? system : null,
          track: generatorMode && track ? track : null,
        }),
      });
      const data = (await response.json()) as PaperResponse;
      if (!response.ok || data.error) {
        setError(data.error ?? "مقدرناش نبني الورقة. جرّب تاني.");
        setResult(null);
        return;
      }
      setResult(data);
      setShowAnswers(false);
    } catch {
      setError("الشبكة قطعت والورقة ما اتبنتش. جرّب تاني.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  const questions = result?.questions ?? [];
  const shortfall = result?.shortfall ?? null;
  // الأسئلة اللي اتستبعدت من الورقة وليه. من غير السطر ده الورقة بتبان ناقصة
  // من غير سبب، والمدرس بيفتكرها عطل. الأسطر دي للمدرس على الشاشة، مش للطبع.
  const skippedGroups = (() => {
    const counts = new Map<string, number>();
    for (const row of result?.skipped ?? []) {
      counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
    }
    return [...counts.entries()];
  })();
  const derived = hasDerivedAnswers(
    questions.map((question) => ({ answer_status: question.answer_status }))
  );

  const stageSelector = (
    <SectionCard title="المرحلة" icon="grad" tone="blue" className="no-print" bodyClassName="space-y-3 p-4 sm:p-5">
      <div className="nz-seg-tabs" role="group" aria-label="المرحلة">
        {STAGES.map((item) => {
          const active = stage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setStage(item.key)}
              className={active ? "inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)] sm:px-3.5 sm:text-sm" : "inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] sm:px-3.5 sm:text-sm"}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );

  // ابتدائي وإعدادي لسه مش في المنصة: بنقولها بالنص بدل ما نسيب اختيار فاضي
  // يبان كأنه بايظ. الحالة دي مقصودة، مش نتيجة فاضية.
  if (stage !== "secondary") {
    return (
      <div className="space-y-5">
        {stageSelector}
        <section className="nz-tcard">
          <EmptyState
            icon="grad"
            tone="amber"
            title="جاري الإضافة في المنصة"
            body={`أسئلة ${stage === "primary" ? "المرحلة الابتدائية" : "المرحلة الإعدادية"} لسه بتتضاف. الورقة دلوقتي بتتجمّع من أسئلة المرحلة الثانوية بس.`}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {stageSelector}
      <SectionCard title="إعدادات الورقة" subtitle="المادة والدرس ونوع الأسئلة والعدد والدرجة — والمنصة تجمّع من البنك" icon="sliders" tone="blue" className="no-print" bodyClassName="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">المادة</span>
            <select
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
              value={subject}
              disabled={generatorMode}
              onChange={(event) => setSubject(event.target.value)}
            >
              {(generatorMode && lockedSubject ? [lockedSubject] : SUBJECTS).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          {generatorMode && (
            <>
              <label className="block text-sm">
                <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">الصف</span>
                <select className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] outline-none focus:border-[#1457e6]" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
                  <option value={1}>الأول الثانوي</option>
                  <option value={2}>الثاني الثانوي</option>
                  <option value={3}>الثالث الثانوي</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">النظام</span>
                <select className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] outline-none focus:border-[#1457e6]" value={system} onChange={(e) => setSystem(e.target.value)}>
                  <option value="general">التعليم العام</option>
                  <option value="baccalaureate">البكالوريا المصرية</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">الشعبة</span>
                <select className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] outline-none focus:border-[#1457e6]" value={track} onChange={(e) => setTrack(e.target.value)}>
                  <option value="">مشترك / كل الشعب</option>
                  <option value="علمي">علمي</option>
                  <option value="أدبي">أدبي</option>
                  <option value="الطب وعلوم الحياة">الطب وعلوم الحياة</option>
                  <option value="الهندسة وعلوم الحاسب">الهندسة وعلوم الحاسب</option>
                  <option value="الآداب والفنون">الآداب والفنون</option>
                </select>
              </label>
            </>
          )}

          <div className="block text-sm sm:col-span-2">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
              اكتب عاوز الاختبار على إيه بالظبط
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                className="min-w-0 flex-1 rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none focus:border-[#1457e6]"
                value={freeText}
                onChange={(event) => setFreeText(event.target.value)}
                placeholder="مثال: اختبار على التفاضل والنهايات مع بعض"
              />
              <button
                type="button"
                className="nz-ghost-btn px-4 py-2.5"
                disabled={interpreting || !freeText.trim()}
                onClick={interpretFreeText}
              >
                {interpreting ? "بنفهم طلبك…" : "افهم طلبي"}
              </button>
            </div>
            {interpreted && (
              <div className="mt-2 rounded-[13px] border border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] p-3 text-sm leading-7">
                <p>{interpreted.understood}</p>
                {interpreted.matched.length > 0 && (
                  <button
                    type="button"
                    className="nz-btn nz-sm mt-2 px-4 py-2"
                    onClick={() => {
                      setSelectedLessonIds(interpreted.matched.map((item) => item.id));
                      setInterpreted(null);
                    }}
                  >
                    أيوه، ده اللي عاوزه — أكّد الاختيار
                  </button>
                )}
              </div>
            )}
          </div>

          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">عدد الأسئلة</span>
            <input
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
              type="number"
              min={1}
              max={60}
              value={countText}
              onChange={(event) => setCountText(event.target.value.replace(/[^\d]/g, ""))}
            />
            {availability && (
              <span className="mt-1 block text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
                {/* الأرقام الكلية اتشالت بقرار صاحب المنصة (20 ديسمبر): المدرس
                    بيشوف اللي هو محتاجه، مش حجم اللي عندنا. اللي بيفضل هنا
                    هو النقص بس، ووقتها بس: لو طلب عدد أكبر من المتاح. */}
                {availability.printable < count && (
                  <>
                    المتاح للمادة دي دلوقتي {availability.printable} سؤال، وطلبت {count}.{" "}
                    الباقي مستني حاجة تتعمل قبل ما يطبع:{" "}
                    {[
                      availability.blocked_symbols > 0
                        ? `${availability.blocked_symbols} سؤال رموزه العلمية لسه ماتكتبتش`
                        : null,
                      availability.blocked_latex > 0
                        ? `${availability.blocked_latex} سؤال نسخته الرياضية ناقصة كلمة وبتتعاد`
                        : null,
                      availability.figure_waiting > 0
                        ? `${availability.figure_waiting} سؤال مستني شكله بيتقص`
                        : null,
                      availability.blocked_options > 0
                        ? `${availability.blocked_options} سؤال اختياراته ناقصة`
                        : null,
                      availability.blocked_figure_text +
                        availability.blocked_other >
                      0
                        ? `${availability.blocked_figure_text + availability.blocked_other} سؤال محتاج مراجعة`
                        : null,
                    ]
                      .filter(Boolean)
                      .join("، ")}
                    . وكلهم بيدخلوا الورقة أول ما يتظبطوا.
                  </>
                )}
              </span>
            )}
          </label>

          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">عدد النماذج</span>
            <select
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
              value={variantCount}
              onChange={(event) => setVariantCount(Number(event.target.value))}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>{n === 1 ? "نموذج واحد" : `${n} نماذج`}</option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">الدرجة الكلية</span>
            <input
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
              type="number"
              min={1}
              max={200}
              value={totalMarks}
              onChange={(event) => setTotalMarks(Number(event.target.value) || 1)}
            />
          </label>
        </div>

        <div className="rounded-[14px] border border-[light-dark(#e2e8f4,#263453)] p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">الجزئية اللي الاختبار عليها</span>
            <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
              اختار درسًا أو بابًا، أو ادمج أكتر من واحد — والعدد جنب كل جزئية هو المتاح فعلًا
            </span>
            {selectedLessons.length > 0 && (
              <button type="button" className="nz-ghost-btn px-3 py-1.5 text-xs" onClick={() => setSelectedLessonIds([])}>
                المادة كلها
              </button>
            )}
          </div>
          {selectedLessons.length > 0 && (
            <p className="mb-2 text-sm font-semibold">
              المختار: {selectedLessons.map((item) => `${item.label} (${item.count})`).join(" + ")}
            </p>
          )}
          <input
            className="mb-2 w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]"
            value={lessonSearch}
            onChange={(event) => setLessonSearch(event.target.value)}
            placeholder="دوّر على درس أو باب…"
          />
          <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {lessons
              .filter((item) => !lessonSearch.trim() || item.label.includes(lessonSearch.trim()))
              .map((item) => (
                <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-[light-dark(#f5f9ff,#101b31)]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[#1457e6]"
                    checked={selectedLessonIds.includes(item.id)}
                    onChange={(event) =>
                      setSelectedLessonIds((current) =>
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter((id) => id !== item.id)
                      )
                    }
                  />
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <span className="text-xs font-bold text-[light-dark(#0d43b8,#9dc2ff)]">{item.count}</span>
                </label>
              ))}
            {lessons.length === 0 && (
              <p className="text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
                لسه مفيش جزئيات مصنّفة في النطاق ده — الورقة هتتبني من المادة كلها.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">نوع الأسئلة</span>
            <select
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={format}
              onChange={(event) => setFormat(event.target.value)}
            >
              <option value="all">الكل</option>
              <option value="mcq">اختيار من متعدد</option>
              <option value="short_answer">إجابة قصيرة</option>
              <option value="essay">مقالي</option>
              <option value="true_false">صح وغلط</option>
              <option value="fill_blank">أكمل</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">مستوى الصعوبة</span>
            <select
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value)}
            >
              <option value="all">الكل</option>
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
              <option value="expert">متفوق</option>
            </select>
            <span className="mt-1 block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
              الأسئلة عشوائية نص وصور: ٢٥٪ بصور بقدر التوفر، ومتدرجة حسب المستوى.
            </span>
          </label>

          <label className="flex min-h-11 items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
            <input
              type="checkbox"
              className="size-4 accent-[#1457e6]"
              checked={officialOnly}
              onChange={(event) => setOfficialOnly(event.target.checked)}
            />
            إجابات رسمية من الوزارة بس
          </label>

          <label className="flex min-h-11 items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
            <input
              type="checkbox"
              className="size-4 accent-[#1457e6]"
              checked={allowFigures}
              onChange={(event) => setAllowFigures(event.target.checked)}
            />
            اسمح بأسئلة فيها شكل (الشكل بيتطبع مقصوص من صفحة المصدر زي ما هو)
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={buildPaper}
            disabled={loading}
            className="nz-btn nz-sm px-5 py-2.5"
          >
            {loading ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : <DemoIcon name="doc" size={16} aria-hidden="true" />}
            {buildLabel ?? (generatorMode ? "ولّد الامتحان من البنك" : "ابنِ الورقة من البنك")}
          </button>

          {questions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowAnswers((value) => !value)}
                className="nz-ghost-btn px-5 py-2.5"
              >
                {showAnswers ? "ورقة الأسئلة" : "ورقة الإجابة"}
              </button>
              <button type="button" onClick={() => window.print()} className="nz-ghost-btn px-5 py-2.5">
                <DemoIcon name="printer" size={16} aria-hidden="true" />
                اطبع أو احفظ PDF
              </button>
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">
            <DemoIcon name="alert" size={16} aria-hidden="true" />
            {error}
          </p>
        )}
      </SectionCard>

      {result?.mix && questions.length > 0 && (
        <section className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] text-[light-dark(#0d43b8,#9dc2ff)] no-print flex-col p-4" role="note">
          <p>{result.mix.note}</p>
        </section>
      )}

      {skippedGroups.length > 0 && (
        <section className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] no-print flex-col p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <DemoIcon name="alert" className="h-4 w-4 text-warning-600" />
            أسئلة اتستبعدت من الورقة
          </h3>
          <ul className="space-y-1 text-sm text-[light-dark(#334155,#c3d2ea)]">
            {skippedGroups.map(([reason, n]) => (
              <li key={reason}>{n > 1 ? `${n} سؤال: ${reason}` : reason}</li>
            ))}
          </ul>
        </section>
      )}

      {shortfall && (
        <section role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] no-print flex-col p-5">
          <p className="font-semibold">البنك مش كفاية للطلب ده</p>
          <p>{shortfall.message}</p>
          <p className="text-[light-dark(#5d6d8c,#a9b8d2)]">
            مش بنكمّل الناقص بتوليد. الورقة اللي بتطلع ناقصة بتقول إنها ناقصة.
          </p>
        </section>
      )}

      {result?.variants && result.variants.length > 1 && (() => {
        const total = result.variants[0]?.questions.length ?? 0;
        const maxChanged = Math.max(...result.variants.map((variant) => variant.changedCount));
        return (
          <section className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] text-[light-dark(#0d43b8,#9dc2ff)] no-print flex-col p-5">
            <p className="font-semibold">
              {maxChanged > 0
                ? `النماذج هتغيّر أرقام ${maxChanged} من ${total} سؤال في الورقة دي.`
                : `النماذج في الورقة دي متطابقة: 0 من ${total} سؤال اتغيّرت أرقامه.`}
            </p>
            <p className="text-[light-dark(#5d6d8c,#a9b8d2)]">
              السؤال اللي مفيش له مواصفة أرقام متحققة بيفضل بنفس نصه في كل النماذج، وده مقصود: مفيش تخمين في ورقة بتتطبع.
            </p>
          </section>
        );
      })()}

      {result?.variants && result.variants.length > 1 &&
        result.variants.map((variant) => (
          <section key={variant.index} className="print-sheet nz-tcard space-y-5 p-6">
            <header className="border-b pb-3">
              <h2 className="text-lg font-bold">ورقة الأسئلة: {subject} — نموذج {variant.label}</h2>
              <p className="text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
                {variant.questions.length} سؤال، {result?.total_marks ?? 0} درجة
              </p>
              <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                {variant.changedCount > 0
                  ? `${variant.changedCount} سؤال اتغيّر فيه الأرقام، والإجابة اتحسبت من العلاقة.`
                  : "مفيش سؤال اتغيّر في النموذج ده: مفيش مواصفة أرقام متحققة للأسئلة اللي في الورقة."}
              </p>
            </header>

            <ol className="space-y-4">
              {variant.questions.map((question, index) => {
                const prev = index > 0 ? variant.questions[index - 1] : null;
                const showPassage = Boolean(question.passage) && (!prev || prev.passage_id !== question.passage_id);
                return (
                <li key={question.id} className="space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      {showPassage && question.passage && (
                        <div className="whitespace-pre-line rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-3 text-sm leading-8">
                          {bidiText(question.passage)}
                        </div>
                      )}
                      {question.carries_question !== true && (
                        <p className="font-medium leading-7">
                          <span className="ml-2 text-[light-dark(#5d6d8c,#a9b8d2)]">{index + 1})</span>
                          {question.stem_latex ? <MathText text={question.stem_latex} /> : bidiText(question.question)}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">({question.marks} درجة)</span>
                  </div>
                  {Array.isArray(question.figures) && question.figures.length > 0 && (
                    <div className="space-y-1 pr-6">
                      {question.figures.map((figure, figureIndex) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={figureIndex} src={figure.url} alt={`شكل السؤال ${index + 1}`} className="max-w-full" style={{ maxHeight: 260, objectFit: "contain" }} />
                      ))}
                    </div>
                  )}
                  {question.carries_question !== true && Array.isArray(question.options) && question.options.length > 0 && (
                    <ul className="grid gap-1 pr-6 text-sm text-[light-dark(#334155,#c3d2ea)] sm:grid-cols-2">
                      {(question.options as unknown[]).map((option, optionIndex) => (
                        <li key={optionIndex}>
                          {ARABIC_LETTERS[optionIndex] ?? String(optionIndex + 1)}){" "}
                          {(() => {
                            const latexOptions = Array.isArray(question.options_latex)
                              ? (question.options_latex as unknown[])
                              : null;
                            // النسخة الرياضية بتتحط للاختيار كله أو لأ. صف فيه
                            // اختيارين بLaTeX واتنين لأ بيطلع أسوأ من النص العادي:
                            // اللي بLaTeX بيفقد الرموز السفلية (λₑ بتبقى λe)
                            // واللي جنبه بيتقلب في السطر العربي. المقيس على
                            // 2026-physics:m3:q43 في PDF مطبوع: الاختيار د طلع
                            // معادلة مقلوبة، والنص العادي كان سليم.
                            const allLatex = Array.isArray(question.options)
                              && (question.options as unknown[]).length > 0
                              && (question.options as unknown[]).every((_, i) => {
                                const v = latexOptions?.[i];
                                return typeof v === "string" && v.trim().length > 0;
                              });
                            const latexOption = allLatex ? latexOptions?.[optionIndex] : null;
                            return typeof latexOption === "string" && latexOption.trim()
                              ? <MathText text={latexOption} />
                              : bidiText(String(option));
                          })()}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
                );
              })}
            </ol>

            <div className="border-t pt-3">
              <h3 className="mb-2 font-bold">ورقة الإجابة — نموذج {variant.label}</h3>
              <ol className="space-y-1 text-sm">
                {variant.questions.map((question, index) => {
                  const provenance = answerProvenance({
                    status: question.answer_status,
                    source: question.source,
                    sourcePage: question.source_page,
                    checkStatus: question.check_status,
                  });
                  return (
                    <li key={question.id} className="flex flex-wrap items-center gap-2">
                      <span className="text-[light-dark(#5d6d8c,#a9b8d2)]">{index + 1})</span>
                      <span className="font-medium">{question.answer ? bidiText(question.answer) : "لا توجد إجابة محفوظة"}</span>
                      <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{provenance.badge}</span>
                      {question.reason && <span className="text-xs text-danger-700">({question.reason})</span>}
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        ))}

      {questions.length > 0 && !showAnswers && !(result?.variants && result.variants.length > 1) && (
        <section className="print-sheet nz-tcard space-y-5 p-6">
          <header className="border-b pb-3">
            <h2 className="text-lg font-bold">ورقة الأسئلة: {subject}</h2>
            <p className="text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
              {questions.length} سؤال، {result?.total_marks ?? 0} درجة
              {result?.selections?.length ? ` — على: ${result.selections.join(" + ")}` : ""}
            </p>
          </header>

          <ol className="space-y-4">
            {questions.map((question, index) => {
              const prev = index > 0 ? questions[index - 1] : null;
              const showPassage = Boolean(question.passage) && (!prev || prev.passage_id !== question.passage_id);
              return (
              <li key={question.id} className="space-y-1">
                {showPassage && question.passage && (
                  <div className="whitespace-pre-line rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-3 text-sm leading-8">
                    {bidiText(question.passage)}
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium leading-7">
                    <span className="ml-2 text-[light-dark(#5d6d8c,#a9b8d2)]">{index + 1})</span>
                    {question.carries_question === true ? null : question.stem_latex ? <MathText text={question.stem_latex} /> : bidiText(question.question)}
                  </p>
                  <span className="shrink-0 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">({question.marks} درجة)</span>
                </div>
                {question.carries_question !== true && Array.isArray(question.parts) && question.parts.length > 0 && (
                  <ol className="mt-1 space-y-2 pr-6">
                    {question.parts.map((part, partIndex) => (
                      <li key={partIndex} className="leading-7">
                        <span className="ml-1 text-[light-dark(#5d6d8c,#a9b8d2)]">{part.n ?? partIndex + 1})</span>{" "}
                        {part.stem_latex ? <MathText text={part.stem_latex} /> : bidiText(part.stem ?? "")}
                        {/* اختيارات الجزء نفسه. الفرع اللي بيطبع اختيارات السؤال
                            كله مش شايف الأجزاء، فجزء اختيار من متعدد كان
                            بيتطبع بجذعه من غير اختياراته. */}
                        {Array.isArray(part.options) && part.options.length > 0 && (
                          <ul className="mt-1 grid gap-1 pr-6 text-sm text-[light-dark(#334155,#c3d2ea)] sm:grid-cols-2">
                            {part.options.map((option, optionIndex) => (
                              <li key={optionIndex}>
                                {ARABIC_LETTERS[optionIndex] ?? String(optionIndex + 1)}){" "}
                                {bidiText(String(option))}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
                {Array.isArray(question.figures) && question.figures.length > 0 && (
                  <div className="space-y-1 pr-6">
                    {question.figures.map((figure, figureIndex) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={figureIndex}
                        src={figure.url}
                        alt={`شكل السؤال ${index + 1}`}
                        className="max-w-full"
                        style={{ maxHeight: 260, objectFit: "contain" }}
                      />
                    ))}
                  </div>
                )}
                {question.carries_question !== true && Array.isArray(question.options) && question.options.length > 0 && (
                  <ul className="grid gap-1 pr-6 text-sm text-[light-dark(#334155,#c3d2ea)] sm:grid-cols-2">
                    {(question.options as unknown[]).map((option, optionIndex) => {
                      // الاختيار اللي ليه نسخة LaTeX بيتطبع بيها: النص الخام فيه
                      // رموز بتتقلب في السطر العربي، والطالب بيقراها غلط.
                      const rawLatex = Array.isArray(question.options_latex)
                        ? (question.options_latex as unknown[])[optionIndex]
                        : null;
                      // النسخة الرياضية بتتطبع بدل النص، فلو هي ضيّعت كلام من
                      // الاختيار بنرجع للنص الأصلي: اختيار ناقص بيوهم الطالب،
                      // والنص الخام أهون من نص مختلف.
                      const latexOption =
                        typeof rawLatex === "string" &&
                        typeof option === "string" &&
                        rawLatex.trim() &&
                        !latexFaithful(option, rawLatex).ok
                          ? null
                          : rawLatex;
                      return (
                        <li key={optionIndex}>
                          {ARABIC_LETTERS[optionIndex] ?? String(optionIndex + 1)}){" "}
                          {typeof latexOption === "string" && latexOption.trim() ? (
                            <MathText text={latexOption} />
                          ) : (
                            bidiText(String(option))
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {question.has_figure && (!question.figures || question.figures.length === 0) && (
                  <p className="pr-6 text-xs" style={{ color: "var(--nz-rose-d, #b02a45)" }}>
                    السؤال ده محتاج شكل، والشكل مش مرفوع معاه — مينفعش يتطبع كده.
                  </p>
                )}
              </li>
              );
            })}
          </ol>
        </section>
      )}

      {questions.length > 0 && showAnswers && (
        <section className="print-sheet nz-tcard space-y-5 p-6">
          <header className="space-y-2 border-b pb-3">
            <h2 className="text-lg font-bold">ورقة الإجابة: {subject}</h2>
            <p className="text-sm leading-6" style={{ color: "var(--nz-ink-soft, #334155)" }}>
              {ANSWER_SHEET_PROVENANCE_LINE}
            </p>
            {derived && (
              <p className="text-sm font-semibold" style={{ color: "var(--nz-rose-d, #b02a45)" }}>
                في الورقة دي إجابات مش رسمية. الإجابات دي مش إجابة رسمية من الوزارة.
              </p>
            )}
          </header>

          <ol className="space-y-4">
            {questions.map((question, index) => {
              const provenance = answerProvenance({
                status: question.answer_status,
                sourcePage: question.source_page,
                source: question.source,
                checkStatus: question.check_status,
              });
              return (
                <li key={question.id} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[light-dark(#5d6d8c,#a9b8d2)]">{index + 1})</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-xs font-semibold"
                      style={
                        provenance.tone === "official"
                          ? { backgroundColor: "var(--nz-green-soft, #dcfce7)", color: "var(--nz-green-d, #166534)" }
                          : provenance.tone === "published"
                            ? { backgroundColor: "var(--nz-blue-soft, #e0f2fe)", color: "var(--nz-blue-d, #075985)" }
                            : provenance.tone === "question_official" || provenance.tone === "teacher"
                              ? { backgroundColor: "var(--nz-amber-soft, #fef3c7)", color: "var(--nz-amber-d, #92400e)" }
                              : { backgroundColor: "var(--nz-rose-soft, #fee2e2)", color: "var(--nz-rose-d, #b02a45)" }
                      }
                    >
                      {provenance.badge}
                    </span>
                  </div>
                  {Array.isArray(question.parts) && question.parts.length > 0 ? (
                    <ol className="space-y-1 pr-6">
                      {question.parts.map((part, partIndex) => (
                        <li key={partIndex} className="leading-7">
                          <span className="ml-1 text-[light-dark(#5d6d8c,#a9b8d2)]">{part.n ?? partIndex + 1})</span>{" "}
                          {part.answer ? bidiText(part.answer) : "لا توجد إجابة محفوظة"}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="leading-7">
                      {question.answer ? bidiText(question.answer) : "لا توجد إجابة محفوظة"}
                      {/* أكتر من حرف بيتحسب صح: المدرس لازم يشوفهم كلهم. */}
                      {Array.isArray(question.accepted_indices) && question.accepted_indices.length > 1 ? (
                        <span className="ms-2 text-xs font-bold" style={{ color: "var(--nz-ink-soft, #334155)" }}>
                          (الأحرف المقبولة: {question.accepted_indices
                            .map((i) => ARABIC_LETTERS[i] ?? String(i + 1))
                            .join("، ")})
                        </span>
                      ) : null}
                    </p>
                  )}
                  <p className="text-xs" style={{ color: "var(--nz-muted, #64748b)" }}>
                    {provenance.note}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {result && questions.length === 0 && !error && (
        <section className="nz-tcard space-y-4 p-5 text-sm" style={{ color: "var(--nz-ink-soft, #334155)" }}>
          <div className="space-y-1">
            <p className="font-semibold">مفيش أسئلة كفاية بالشروط دي</p>
            <p>{shortfall?.message ?? "البنك مفيهوش أسئلة مطابقة للاختيارات اللي فوق."}</p>
          </div>
          <p className="text-[light-dark(#5d6d8c,#a9b8d2)]">وسّع البحث بدل ما الورقة تطلع فاضية:</p>
          <div className="flex flex-wrap gap-2">
            {selectedLessons.length > 0 && (
              <button
                type="button"
                className="nz-ghost-btn px-4 py-2"
                onClick={() => setSelectedLessonIds([])}
              >
                من غير تحديد جزئية
              </button>
            )}
            {format !== "all" && (
              <button
                type="button"
                className="nz-ghost-btn px-4 py-2"
                onClick={() => { setFormat("all"); void buildPaper(); }}
              >
                كل أنواع الأسئلة
              </button>
            )}
            {officialOnly && (
              <button
                type="button"
                className="nz-ghost-btn px-4 py-2"
                onClick={() => { setOfficialOnly(false); void buildPaper(); }}
              >
                اسمح بالإجابات المستخرجة كمان
              </button>
            )}
            {count > 3 && (
              <button
                type="button"
                className="nz-ghost-btn px-4 py-2"
                onClick={() => { setCountText(String(Math.max(3, Math.floor(Math.max(1, count) / 2)))); void buildPaper(); }}
              >
                قلّل العدد
              </button>
            )}
          </div>
          <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
            الورقة بتتجمّع من أسئلة موجودة في البنك، ومبنكمّلش الناقص بتوليد.
          </p>
        </section>
      )}

    </div>
  );
}
