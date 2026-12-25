"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import { gradeDraft } from "@/lib/whatsapp-link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Minus,
  NotebookPen,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Send,
} from "lucide-react";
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
}: GradingWorkspaceProps) {
  const router = useRouter();

  const gradeMessage = gradeDraft({
    studentName,
    assessmentTitle,
    scoreLabel: formatScore(Number(finalScore ?? aiScore ?? 0)),
    totalLabel: formatScore(totalMarks),
    teacherName,
  });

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
      <header className="sidebar-navy flex flex-wrap items-center justify-between gap-4 rounded-panel px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <AvatarInitials name={studentName} tone="teal" className="size-12 text-sm" />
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
          icon={NotebookPen}
          tone="amber"
          ariaLabel="إجابة السؤال المقالي"
          action={<StatusPill tone="amber">تصحيح يدوي</StatusPill>}
          bodyClassName="p-4 sm:p-5"
        >
          <p className="whitespace-pre-wrap rounded-card border border-line bg-surface-raised p-4 text-sm leading-8 text-ink-soft">{essayAnswer}</p>
          <p className="mt-2 text-caption leading-6 text-ink-muted">
            الإجابة دي مكتوبة على الكيبورد، والتصحيح الآلي مابيلمسهاش. الدرجة بتتحدد منك إنت.
          </p>
        </SectionCard>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* الجزء الأيمن: ورقة الطالب */}
        <SectionCard
          title="ورقة الطالب"
          subtitle="خط يد الطالب كما سلّمه — اضغط أي سؤال مظلّل لمراجعته"
          icon={FileText}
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
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <span className="px-1 text-sm font-semibold tabular-nums text-ink-soft">
                  {formatNumber(pageIndex + 1)} / {formatNumber(pages.length)}
                </span>
                <button
                  type="button"
                  onClick={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
                  disabled={pageIndex === pages.length - 1}
                  aria-label="الصفحة التالية"
                  className="page-btn"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
              </div>
            ) : null
          }
        >
          <div className="max-h-[75vh] overflow-auto bg-surface-muted p-3">
            {!currentPage ? (
              <EmptyState icon={FileText} tone="blue" title="مفيش صور تتعرض" body="الورقة دي مفيهاش صفحات مرفوعة قابلة للعرض." />
            ) : currentPage.kind === "pdf" ? (
              <iframe
                src={currentPage.url}
                title="ملف PDF للطالب"
                className="nz-qr-white h-[70vh] w-full rounded-control border border-line"
              />
            ) : (
              <div dir="ltr" className="relative mx-auto w-full max-w-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPage.url}
                  alt={`صفحة ${pageIndex + 1} من ورقة الطالب`}
                  decoding="async"
                  fetchPriority="high"
                  className="nz-qr-white block h-auto w-full rounded-control border border-line"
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
                        "absolute rounded-control border-2 transition-shadow",
                        color.box,
                        isActive ? "ring-2 ring-[var(--primary)]" : ""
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
                          "absolute -top-3 left-1 rounded-control px-1.5 py-0.5 text-xs font-bold",
                          color.chip
                        )}
                      >
                        <span className="inline-flex items-center gap-0.5">
                          {awarded >= grade.max_mark ? <Check size={12} aria-hidden="true" /> : awarded <= 0 ? <X size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}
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
          icon={ClipboardCheck}
          tone="amber"
          ariaLabel="درجات الأسئلة"
          className="flex flex-col"
        >

          <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4">
            {grades.length === 0 ? (
              <EmptyState icon={ClipboardCheck} tone="amber" title="مفيش أسئلة مستخرجة من الورقة دي" />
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

          <div className="space-y-3 border-t border-line p-4">
            <div>
              <label htmlFor="feedback-summary" className="label">
                ملخص الأداء (يصل لولي الأمر)
              </label>
              <textarea
                id="feedback-summary"
                rows={3}
                value={summary}
                disabled={readOnly || submitting}
                onChange={(e) => setSummary(e.target.value)}
                className="input resize-none text-sm"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="alert-error"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="space-y-2 rounded-control border border-line bg-surface-muted px-3 py-2">
              <p className="text-xs font-semibold text-ink-soft">
                ابعت النتيجة بنفسك من واتسابك (الموقع مابيبعتش حاجة لوحده):
              </p>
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
            </div>

            {notice ? (
              <p
                role="status"
                className="alert-success"
              >
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </p>
            ) : null}

            {canApprove ? (
              <>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={submitting || grades.length === 0 || hasInvalid}
                  className="btn-teal w-full py-3"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      بيعتمد ويطلّع الملف...
                    </>
                  ) : (
                    <>
                      <Send size={16} aria-hidden="true" />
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
                className="btn-secondary w-full py-3"
              >
                <Download size={16} aria-hidden="true" />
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
        "rounded-card border p-3 transition-colors",
        isActive ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-line bg-surface"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => onActivate(grade.question_number, grade.page_index)}
            aria-pressed={isActive}
            className="flex min-h-11 items-center rounded-control text-start font-bold text-ink hover:text-[var(--primary-hover)]"
          >
            السؤال {grade.question_number}
          </button>
          {grade.topic_tag ? (
            <p className="text-xs text-ink-muted">{grade.topic_tag}</p>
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
              "input min-h-11 w-16 px-2 py-1.5 text-center tabular-nums",
              invalid ? "border-danger-600 focus:border-danger-600" : ""
            )}
          />
          <span className="text-sm font-semibold text-ink-muted" dir="ltr">/ {formatNumber(grade.max_mark)}</span>
        </div>
      </div>

      <div className="mt-3">
        <label
          htmlFor={`comment-${grade.question_number}`}
          className="mb-1 block text-xs font-semibold text-ink-muted"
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
          className="input resize-none text-sm"
        />
      </div>
    </article>
  );
});
