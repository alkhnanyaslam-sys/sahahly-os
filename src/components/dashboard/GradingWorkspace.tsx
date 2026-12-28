"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { memo, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import { gradeDraft, renderTemplate } from "@/lib/whatsapp-link";
import { cn, formatNumber, formatScore } from "@/lib/utils";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import type { BoundingBox, SubmissionStatus } from "@/types/database";

export interface WorkspaceGrade {
  question_number: number;
  topic_tag: string | null;
  max_mark: number;
  awarded_mark: number;
  is_correct: boolean;
  ai_comment: string | null;
  bounding_box: BoundingBox | null;
  page_index: number;
}

export interface WorkspacePage {
  url: string;
  kind: "image" | "pdf";
}

interface GradingWorkspaceProps {
  submissionId: string;
  status: SubmissionStatus;
  studentName: string;
  studentCode: string;
  parentPhone: string | null;
  studentPhone: string | null;
  teacherName: string | null;
  assessmentTitle: string;
  totalMarks: number;
  aiScore: number | null;
  finalScore: number | null;
  feedbackSummary: string | null;
  /** إجابة السؤال المقالي اللي الطالب كتبها على الكيبورد. بتتصحح يدويًا. */
  essayAnswer?: string | null;
  pages: WorkspacePage[];
  grades: WorkspaceGrade[];
  gradedPdfUrl: string | null;
  canApprove: boolean;
  resultTemplate?: string | null;
}

interface EditableGrade {
  awarded: string;
  comment: string;
}

interface ApproveResponse {
  ok?: boolean;
  status?: string;
  error?: string;
  whatsapp?: { attempted?: boolean; sent?: boolean; error?: string };
}

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending_ai: "بيتصحح آليًا",
  needs_review: "بانتظار المراجعة",
  approved: "معتمد",
  sent_to_parent: "أُرسل لولي الأمر",
};

function markColor(grade: WorkspaceGrade, awarded: number) {
  if (awarded >= grade.max_mark) return "success" as const;
  if (awarded <= 0) return "danger" as const;
  return "warning" as const;
}

const COLOR_CLASSES = {
  success: {
    box: "border-success-600 bg-success-50/30",
    chip: "bg-success-600 text-white",
  },
  danger: {
    box: "border-danger-600 bg-danger-50/30",
    chip: "bg-danger-600 text-white",
  },
  warning: {
    box: "border-warning-600 bg-warning-50/30",
    chip: "bg-warning-600 text-white",
  },
} as const;

export default function GradingWorkspace({
  submissionId,
  status,
  studentName,
  studentCode,
  parentPhone,
  studentPhone,
  teacherName,
  assessmentTitle,
  totalMarks,
  aiScore,
  finalScore,
  feedbackSummary,
  essayAnswer,
  pages,
  grades,
  gradedPdfUrl,
  canApprove,
  resultTemplate = null,
}: GradingWorkspaceProps) {
  const router = useRouter();

  const scoreLabel = formatScore(Number(finalScore ?? aiScore ?? 0));
  const totalLabel = formatScore(totalMarks);
  const gradeMessage = renderTemplate(
    resultTemplate,
    { student: studentName, assessment: assessmentTitle, score: scoreLabel, total: totalLabel },
    gradeDraft({ studentName, assessmentTitle, scoreLabel, totalLabel, teacherName })
  );
  // النتيجة ما تطلعش لولي الأمر قبل اعتمادها: قبل الاعتماد الدرجة لسه
  // ممكن تتغير، والنص الافتراضي بيقول «اتراجع واعتمد».
  const resultApproved = status === "approved" || status === "sent_to_parent";

  /**
   * تسجيل إن المدرس فتح واتساب بالنتيجة. مفيش إرسال من الموقع: الرابط بيفتح
   * واتساب على رسالة جاهزة، والمدرس هو اللي يدوس إرسال من تليفونه.
   */
  function logSend(target: "student" | "parent") {
    void fetch("/api/grading/whatsapp-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submission_id: submissionId, target }),
      keepalive: true,
    }).catch(() => undefined);
  }

  const [edits, setEdits] = useState<Record<number, EditableGrade>>(() => {
    const initial: Record<number, EditableGrade> = {};
    for (const grade of grades) {
      initial[grade.question_number] = {
        awarded: String(grade.awarded_mark),
        comment: grade.ai_comment ?? "",
      };
    }
    return initial;
  });
  const [summary, setSummary] = useState(feedbackSummary ?? "");
  const [pageIndex, setPageIndex] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const readOnly = !canApprove;

  const parsedMarks = useMemo(() => {
    const result = new Map<number, number | null>();
    for (const grade of grades) {
      const raw = edits[grade.question_number]?.awarded ?? "";
      const value = Number(raw.replace(",", "."));
      const valid =
        raw.trim() !== "" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= grade.max_mark;
      result.set(grade.question_number, valid ? value : null);
    }
    return result;
  }, [edits, grades]);

  const hasInvalid = Array.from(parsedMarks.values()).some((v) => v === null);

  const liveTotal = useMemo(() => {
    let sum = 0;
    for (const value of parsedMarks.values()) sum += value ?? 0;
    return Math.round(sum * 100) / 100;
  }, [parsedMarks]);

  const displayTotal = readOnly ? (finalScore ?? aiScore ?? liveTotal) : liveTotal;

  const currentPage = pages[pageIndex];
  const pageGrades = useMemo(
    () => grades.filter((grade) => grade.page_index === pageIndex),
    [grades, pageIndex]
  );

  const updateEdit = useCallback(
    (questionNumber: number, patch: Partial<EditableGrade>) => {
      setEdits((prev) => ({
        ...prev,
        [questionNumber]: {
          awarded: prev[questionNumber]?.awarded ?? "0",
          comment: prev[questionNumber]?.comment ?? "",
          ...patch,
        },
      }));
    },
    []
  );

  const activateQuestion = useCallback(
    (questionNumber: number, questionPage: number) => {
      setActiveQuestion(questionNumber);
      if (questionPage !== pageIndex && questionPage < pages.length) {
        setPageIndex(questionPage);
      }
    },
    [pageIndex, pages.length]
  );

  async function handleApprove() {
    setError(null);
    setNotice(null);

    if (hasInvalid) {
      setError("اتأكد إن كل درجة رقم صحيح بين صفر والدرجة الكاملة للسؤال.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/submissions/${submissionId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: grades.map((grade) => ({
            question_number: grade.question_number,
            awarded_mark: parsedMarks.get(grade.question_number) ?? 0,
            ai_comment: (edits[grade.question_number]?.comment ?? "").trim() || null,
          })),
          feedback_summary: summary.trim() || null,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as ApproveResponse;

      if (!response.ok) {
        setError(body.error ?? "مقدرناش نعتمد الورقة. جرّب تاني.");
        setSubmitting(false);
        return;
      }

      if (body.whatsapp?.attempted && !body.whatsapp.sent) {
        setNotice(
          `الورقة اتعتمدت، بس مقدرناش نبعت الواتساب: ${body.whatsapp.error ?? "سبب مش معروف"}.`
        );
      } else {
        setNotice("الورقة اتعتمدت.");
      }

      router.refresh();
      setSubmitting(false);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="bg-[linear-gradient(120deg,#0a2154,#1457e6_75%,#0bb39a_140%)] flex flex-wrap items-center justify-between gap-4 rounded-[18px] px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <AvatarInitials name={studentName} tone="teal" size={48} />
          <div>
          <h1 className="text-xl font-extrabold">{studentName}</h1>
          <p className="mt-0.5 text-sm text-white/65">
            {assessmentTitle}
            {studentCode ? (
              <>
                {" · "}
                <span dir="ltr">{studentCode}</span>
              </>
            ) : null}
          </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <StatusPill tone="amber">{STATUS_LABELS[status]}</StatusPill>
          <div className="text-center">
            <p className="text-xs font-bold text-white/55">الدرجة</p>
            <p className="text-3xl font-extrabold tabular-nums" dir="ltr">
              {formatScore(displayTotal)}
              <span className="text-base font-semibold text-white/55"> / {formatNumber(totalMarks)}</span>
            </p>
          </div>
        </div>
      </header>

      {/* السؤال المقالي: الطالب كتبه على الكيبورد، والمدرس بيقراه ويصححه بنفسه.
          مفيش تصحيح آلي هنا، ومفيش درجة مقترحة للمقالي. */}
      {essayAnswer ? (
        <SectionCard
          title="إجابة السؤال المقالي"
          icon="notebook"
          tone="amber"
          ariaLabel="إجابة السؤال المقالي"
          action={<StatusPill tone="amber">تصحيح يدوي</StatusPill>}
          bodyClassName="p-4 sm:p-5"
        >
          <p className="whitespace-pre-wrap rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-4 text-sm leading-8 text-[light-dark(#334155,#c3d2ea)]">{essayAnswer}</p>
          <p className="mt-2 text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
            الإجابة دي مكتوبة على الكيبورد، والتصحيح الآلي مابيلمسهاش. الدرجة بتتحدد منك إنت.
          </p>
        </SectionCard>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* الجزء الأيمن: ورقة الطالب */}
        <SectionCard
          title="ورقة الطالب"
          subtitle="خط يد الطالب كما سلّمه — اضغط أي سؤال مظلّل لمراجعته"
          icon="doc"
          tone="blue"
          ariaLabel="ورقة الطالب"
          action={
            pages.length > 1 ? (
              <div className="pagination">
                <button
                  type="button"
                  onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
                  disabled={pageIndex === 0}
                  aria-label="الصفحة السابقة"
                  className="page-btn"
                >
                  <DemoIcon name="chevronR" size={16} aria-hidden="true" />
                </button>
                <span className="px-1 text-sm font-semibold tabular-nums text-[light-dark(#334155,#c3d2ea)]">
                  {formatNumber(pageIndex + 1)} / {formatNumber(pages.length)}
                </span>
                <button
                  type="button"
                  onClick={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
                  disabled={pageIndex === pages.length - 1}
                  aria-label="الصفحة التالية"
                  className="page-btn"
                >
                  <DemoIcon name="chevronL" size={16} aria-hidden="true" />
                </button>
              </div>
            ) : null
          }
        >
          <div className="max-h-[75vh] overflow-auto bg-[light-dark(#edf1f8,#1b2947)] p-3">
            {!currentPage ? (
              <EmptyState icon="doc" tone="blue" title="مفيش صور تتعرض" body="الورقة دي مفيهاش صفحات مرفوعة قابلة للعرض." />
            ) : currentPage.kind === "pdf" ? (
              <>
                {/*
                  عزل ملف الطالب: sandbox بلا allow-same-origin/popups/forms/
                  top-navigation/modals — المحتوى ما يوصلش لصفحة المدرس ولا
                  يحوّلها ولا يفتح نوافذ. allow-scripts لعارض PDF.js في
                  Firefox وallow-downloads لزر التحميل الشرعي جوه العارض.
                  Chrome بيحجب عارضه المدمج جوه أي sandbox، فالرابط اللي
                  تحت (بره الـiframe) بيخلي الفتح/التحميل الشرعي شغال دايمًا.
                */}
                <iframe
                  src={currentPage.url}
                  title="ملف PDF للطالب"
                  sandbox="allow-scripts allow-downloads"
                  referrerPolicy="no-referrer"
                  className="nz-qr-white h-[70vh] w-full rounded-[12px] border border-[light-dark(#e2e8f4,#263453)]"
                />
                <a
                  href={currentPage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-sm font-semibold underline"
                >
                  لو ما ظهرش الملف هنا، افتحه أو حمّله في تبويب جديد
                </a>
              </>
            ) : (
              <div dir="ltr" className="relative mx-auto w-full max-w-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPage.url}
                  alt={`صفحة ${pageIndex + 1} من ورقة الطالب`}
                  decoding="async"
                  fetchPriority="high"
                  style={{ aspectRatio: "auto 3 / 4" }}
                  className="nz-qr-white block h-auto w-full rounded-[12px] border border-[light-dark(#e2e8f4,#263453)]"
                />
                {pageGrades.map((grade) => {
                  if (!grade.bounding_box) return null;
                  const [ymin, xmin, ymax, xmax] = grade.bounding_box;
                  const awarded = parsedMarks.get(grade.question_number) ?? 0;
                  const color = COLOR_CLASSES[markColor(grade, awarded)];
                  const isActive = activeQuestion === grade.question_number;
                  return (
                    <button
                      key={grade.question_number}
                      type="button"
                      onClick={() => setActiveQuestion(grade.question_number)}
                      aria-label={`السؤال ${formatNumber(grade.question_number)}`}
                      className={cn(
                        "absolute rounded-[12px] border-2 transition-shadow",
                        color.box,
                        isActive ? "ring-2 ring-[#1457e6]" : ""
                      )}
                      style={{
                        top: `${ymin / 10}%`,
                        left: `${xmin / 10}%`,
                        height: `${Math.max(0, ymax - ymin) / 10}%`,
                        width: `${Math.max(0, xmax - xmin) / 10}%`,
                      }}
                    >
                      <span
                        className={cn(
                          "absolute -top-3 left-1 rounded-[12px] px-1.5 py-0.5 text-xs font-bold",
                          color.chip
                        )}
                      >
                        <span className="inline-flex items-center gap-0.5">
                          {awarded >= grade.max_mark ? <DemoIcon name="check" size={12} aria-hidden="true" /> : awarded <= 0 ? <DemoIcon name="x" size={12} aria-hidden="true" /> : <DemoIcon name="minus" size={12} aria-hidden="true" />}
                          {formatScore(awarded)}/{formatNumber(grade.max_mark)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </SectionCard>

        {/* الجزء الأيسر: الأسئلة والدرجات */}
        <SectionCard
          title={readOnly ? "درجات الأسئلة" : "راجع الدرجات وعدّلها"}
          subtitle="درجة كل سؤال وتعليقه — اعتمادك قبل ما توصل لولي الأمر"
          icon="clipboard"
          tone="amber"
          ariaLabel="درجات الأسئلة"
          className="flex flex-col"
        >

          <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4">
            {grades.length === 0 ? (
              <EmptyState icon="clipboard" tone="amber" title="مفيش أسئلة مستخرجة من الورقة دي" />
            ) : (
              grades.map((grade) => (
                <QuestionGradeCard
                  key={grade.question_number}
                  grade={grade}
                  edit={edits[grade.question_number]}
                  parsed={parsedMarks.get(grade.question_number)}
                  readOnly={readOnly}
                  submitting={submitting}
                  isActive={activeQuestion === grade.question_number}
                  onActivate={activateQuestion}
                  onEdit={updateEdit}
                />
              ))
            )}
          </div>

          <div className="space-y-3 border-t border-[light-dark(#e2e8f4,#263453)] p-4">
            <div>
              <label htmlFor="feedback-summary" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                ملخص الأداء (يصل لولي الأمر)
              </label>
              <textarea
                id="feedback-summary"
                rows={3}
                value={summary}
                disabled={readOnly || submitting}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 resize-none text-sm"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"
              >
                <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="space-y-2 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#edf1f8,#1b2947)] px-3 py-2">
              <p className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
                {resultApproved
                  ? "ابعت النتيجة بنفسك من واتسابك (الموقع مابيبعتش حاجة لوحده):"
                  : "اعتمد النتيجة الأول، وبعدها تظهر أزرار إرسالها للطالب وولي الأمر على واتساب."}
              </p>
              {resultApproved ? (
              <div className="flex flex-wrap items-center gap-2">
                <WhatsAppAction
                  phone={studentPhone}
                  compact
                  message={gradeMessage}
                  label="واتساب للطالب"
                  reason="مفيش رقم واتساب صالح للطالب"
                  onClick={() => logSend("student")}
                />
                <WhatsAppAction
                  phone={parentPhone}
                  compact
                  message={gradeMessage}
                  label="واتساب لولي الأمر"
                  reason="مفيش رقم واتساب صالح لولي الأمر"
                  onClick={() => logSend("parent")}
                />
              </div>
              ) : null}
            </div>

            {notice ? (
              <p
                role="status"
                className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]"
              >
                <DemoIcon name="checkCircle" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </p>
            ) : null}

            {canApprove ? (
              <>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={submitting || grades.length === 0 || hasInvalid}
                  className="nz-btn nz-teal nz-sm w-full py-3"
                >
                  {submitting ? (
                    <>
                      <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
                      بيعتمد ويطلّع الملف...
                    </>
                  ) : (
                    <>
                      <DemoIcon name="send" size={16} aria-hidden="true" />
                      اعتماد النتيجة
                    </>
                  )}
                </button>
              </>
            ) : gradedPdfUrl ? (
              <a
                href={gradedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nz-ghost-btn w-full py-3"
              >
                <DemoIcon name="download" size={16} aria-hidden="true" />
                تحميل ملف PDF بعد التصحيح
              </a>
            ) : null}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

type QuestionGradeCardProps = {
  grade: WorkspaceGrade;
  edit: EditableGrade | undefined;
  parsed: number | null | undefined;
  readOnly: boolean;
  submitting: boolean;
  isActive: boolean;
  onActivate: (questionNumber: number, pageIndex: number) => void;
  onEdit: (questionNumber: number, patch: Partial<EditableGrade>) => void;
};

const QuestionGradeCard = memo(function QuestionGradeCard({
  grade,
  edit,
  parsed,
  readOnly,
  submitting,
  isActive,
  onActivate,
  onEdit,
}: QuestionGradeCardProps) {
  const invalid = parsed === null;
  const color = COLOR_CLASSES[markColor(grade, parsed ?? 0)];

  return (
    <article
      onClick={() => onActivate(grade.question_number, grade.page_index)}
      className={cn(
        "rounded-[16px] border p-3 transition-colors",
        isActive ? "border-[#1457e6] bg-[light-dark(#e8f0fe,#16294f)]" : "border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)]"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => onActivate(grade.question_number, grade.page_index)}
            aria-pressed={isActive}
            className="flex min-h-11 items-center rounded-[12px] text-start font-bold text-[light-dark(#0a1e46,#f2f6ff)] hover:text-[light-dark(#0d43b8,#9dc2ff)]"
          >
            السؤال {grade.question_number}
          </button>
          {grade.topic_tag ? (
            <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{grade.topic_tag}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("badge border-transparent", color.chip)}>
            {parsed !== null && parsed !== undefined
              ? parsed >= grade.max_mark
                ? "صحيح"
                : parsed <= 0
                  ? "خطأ"
                  : "جزئي"
              : "—"}
          </span>
          <label className="sr-only" htmlFor={`mark-${grade.question_number}`}>
            درجة السؤال {grade.question_number}
          </label>
          <input
            id={`mark-${grade.question_number}`}
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={edit?.awarded ?? ""}
            disabled={readOnly || submitting}
            onChange={(event) =>
              onEdit(grade.question_number, { awarded: event.target.value })
            }
            aria-invalid={invalid}
            className={cn(
              "w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 min-h-11 w-16 px-2 py-1.5 text-center tabular-nums",
              invalid ? "border-danger-600 focus:border-danger-600" : ""
            )}
          />
          <span className="text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]" dir="ltr">/ {formatNumber(grade.max_mark)}</span>
        </div>
      </div>

      <div className="mt-3">
        <label
          htmlFor={`comment-${grade.question_number}`}
          className="mb-1 block text-xs font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"
        >
          التعليق
        </label>
        <textarea
          id={`comment-${grade.question_number}`}
          rows={2}
          value={edit?.comment ?? ""}
          disabled={readOnly || submitting}
          onChange={(event) =>
            onEdit(grade.question_number, { comment: event.target.value })
          }
          placeholder={readOnly ? "—" : "أضف تعليقًا عربيًا للطالب (اختياري)"}
          className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 resize-none text-sm"
        />
      </div>
    </article>
  );
});
