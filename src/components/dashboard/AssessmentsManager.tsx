"use client";

import ModalPortal from "@/components/ModalPortal";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { countPhrase, SUBMISSIONS } from "@/lib/arabic-count";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState, IconTile, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { createClient } from "@/lib/supabase/client";
import { cn, formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import type { AssessmentType } from "@/types/database";

export interface ManagerAssessmentGroup {
  id: string;
  name: string;
  grade_level: string;
}

export interface ManagerAssessment {
  id: string;
  group_id: string | null;
  title: string;
  type: AssessmentType;
  total_marks: number;
  mark_scheme_url: string | null;
  has_rubric: boolean;
  deadline: string | null;
  /** شكل الأسئلة: اختيار من متعدد بس، أو اختيار من متعدد + مقالي. */
  answer_mode?: "mcq" | "mcq_essay" | null;
  duration_minutes?: number | null;
  expected_question_count?: number | null;
  published_at?: string | null;
  questions_count?: number;
  pending_approval_count?: number;
  approved_count?: number;
  created_at: string;
  submissions_count: number;
}

interface AssessmentsManagerProps {
  teacherId: string;
  groups: ManagerAssessmentGroup[];
  assessments: ManagerAssessment[];
}

interface AssessmentForm {
  id?: string;
  title: string;
  type: AssessmentType;
  /** شكل الأسئلة، منفصل عن نوع الواجب (واجب/اختبار/امتحان تجريبي). */
  answer_mode: "mcq" | "mcq_essay";
  group_id: string;
  total_marks: string;
  /** قيمة حقل datetime-local (بتوقيت القاهرة) أو فارغ. */
  deadline: string;
  duration_minutes: string;
  expected_question_count: string;
  /** مسار نموذج الإجابة الحالي في التخزين (إن وُجد). */
  existing_scheme: string | null;
  new_scheme_file: File | null;
  remove_scheme: boolean;
}

type Feedback = { kind: "success" | "error"; text: string } | null;

const TYPE_LABELS: Record<AssessmentType, string> = {
  homework: "واجب",
  quiz: "اختبار قصير",
  mock_exam: "امتحان تجريبي",
};

const SCHEME_BUCKET = "mark-schemes";
const SCHEME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ANSWER_MODE_LABELS: Record<"mcq" | "mcq_essay", string> = {
  mcq: "اختيار من متعدد بس",
  mcq_essay: "اختياري + مقالي",
};

const EMPTY_FORM: AssessmentForm = {
  title: "",
  type: "homework",
  answer_mode: "mcq",
  group_id: "",
  total_marks: "",
  deadline: "",
  duration_minutes: "30",
  expected_question_count: "10",
  existing_scheme: null,
  new_scheme_file: null,
  remove_scheme: false,
};

/** يحوّل ISO إلى قيمة datetime-local بتوقيت القاهرة (YYYY-MM-DDTHH:mm). */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** يحوّل قيمة datetime-local (بتوقيت القاهرة) إلى ISO مع إزاحة صحيحة. */
function localInputToIso(value: string): string | null {
  if (!value) return null;
  const [datePart, timePart] = value.split("T");
  if (!datePart || !timePart) return null;
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  if ([y, m, d, hh, mm].some((n) => n === undefined || Number.isNaN(n))) return null;

  // نحسب إزاحة القاهرة (قد تتغير مع التوقيت الصيفي) عند هذا التاريخ.
  const guess = new Date(Date.UTC(y!, m! - 1, d!, hh!, mm!));
  const cairoParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(guess);
  const g = (type: string) => Number(cairoParts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  const offsetMs = asUtc - guess.getTime();
  return new Date(guess.getTime() - offsetMs).toISOString();
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <ModalPortal scopeClass="nz-teacher" onClose={onClose}>
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button type="button" aria-label="إغلاق" className="absolute inset-0 bg-[#0a1e46]/40" onClick={onClose} />
      <div className="modal relative max-h-[90vh] overflow-y-auto p-0">
        <div className="flex items-center justify-between border-b border-[light-dark(#e2e8f4,#263453)] px-5 py-4">
          <h2 className="text-lg font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex size-11 items-center justify-center rounded-[12px] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-[light-dark(#f5f8fd,#16243f)]"
          >
            <DemoIcon name="x" size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
    </ModalPortal>
  );
}

export default function AssessmentsManager({
  teacherId,
  groups,
  assessments: initialAssessments,
}: AssessmentsManagerProps) {
  const router = useRouter();
  const schemeInputRef = useRef<HTMLInputElement>(null);

  const [assessments, setAssessments] = useState<ManagerAssessment[]>(initialAssessments);
  useEffect(() => setAssessments(initialAssessments), [initialAssessments]);

  const [form, setForm] = useState<AssessmentForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const groupNameById = useMemo(
    () => new Map(groups.map((group) => [group.id, group.name])),
    [groups]
  );

  function openCreate() {
    setModalError(null);
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(assessment: ManagerAssessment) {
    setModalError(null);
    setForm({
      id: assessment.id,
      title: assessment.title,
      type: assessment.type,
      answer_mode: assessment.answer_mode === "mcq_essay" ? "mcq_essay" : "mcq",
      group_id: assessment.group_id ?? "",
      total_marks: String(assessment.total_marks),
      deadline: isoToLocalInput(assessment.deadline),
      duration_minutes: String(assessment.duration_minutes ?? 30),
      expected_question_count: String(assessment.expected_question_count ?? 10),
      existing_scheme: assessment.mark_scheme_url,
      new_scheme_file: null,
      remove_scheme: false,
    });
  }

  function closeModal() {
    setForm(null);
    setModalError(null);
  }

  function handleSchemeChange(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked || !form) return;
    setModalError(null);

    if (!(picked.type in SCHEME_TYPES)) {
      setModalError("صيغة الملف مش مدعومة. الصيغ اللي بنقبلها: JPG, PNG, WEBP, PDF.");
      return;
    }
    if (picked.size > MAX_FILE_SIZE) {
      setModalError("حجم الملف أكبر من 10 ميجابايت.");
      return;
    }
    setForm({ ...form, new_scheme_file: picked, remove_scheme: false });
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setModalError(null);

    const totalMarks = Number(form.total_marks.replace(",", "."));
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
      setModalError("الدرجة الكلية لازم تكون رقم أكبر من صفر.");
      return;
    }
    if (!form.group_id) { setModalError("اختار المجموعة اللي هيوصلها التقييم."); return; }
    const durationMinutes = Number(form.duration_minutes);
    const expectedCount = Number(form.expected_question_count);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) { setModalError("مدة الحل لازم تكون من 1 لـ600 دقيقة."); return; }
    if (!Number.isInteger(expectedCount) || expectedCount < 1 || expectedCount > 500) { setModalError("عدد الأسئلة لازم يكون من 1 لـ500."); return; }
    if (form.title.trim().length < 2) {
      setModalError("العنوان قصير جدًا.");
      return;
    }

    setBusy(true);
    try {
      let schemePath: string | null = form.remove_scheme ? null : form.existing_scheme;

      if (form.new_scheme_file) {
        const extension = SCHEME_TYPES[form.new_scheme_file.type] ?? "jpg";
        const path = `${teacherId}/schemes/${crypto.randomUUID()}.${extension}`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from(SCHEME_BUCKET)
          .upload(path, form.new_scheme_file, {
            contentType: form.new_scheme_file.type,
            upsert: false,
          });
        if (uploadError) {
          setModalError("مقدرناش نرفع نموذج الإجابة. جرّب تاني.");
          return;
        }
        schemePath = path;
      }

      const isEdit = Boolean(form.id);
      const response = await fetch("/api/assessments", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          title: form.title.trim(),
          type: form.type,
          answer_mode: form.answer_mode,
          group_id: form.group_id,
          duration_minutes: durationMinutes,
          expected_question_count: expectedCount,
          total_marks: totalMarks,
          mark_scheme_url: schemePath,
          deadline: localInputToIso(form.deadline),
        }),
      });

      if (!response.ok) {
        setModalError(await readError(response, "مقدرناش نحفظ الواجب."));
        return;
      }
      const saved = (await response.json().catch(() => ({}))) as {
        assessment?: { id?: string };
      };

      closeModal();
      if (!isEdit && saved.assessment?.id) {
        // الإنشاء وحده مسودة لا تصل للطالب. نوجّه المدرس فورًا
        // لإضافة الأسئلة ثم النشر الصريح من صفحة الأسئلة.
        router.push(`/dashboard/assessments/${saved.assessment.id}/questions`);
        return;
      }
      setFeedback({ kind: "success", text: "اتعدل التقييم." });
      router.refresh();
    } catch {
      setModalError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAssessment(assessment: ManagerAssessment) {
    const cascadeWarning =
      assessment.submissions_count > 0
        ? ` هيتحذف كمان ${countPhrase(assessment.submissions_count, SUBMISSIONS)} بدرجاتهم وملفاتهم نهائيًا.`
        : "";
    const ok = window.confirm(
      `حذف "${assessment.title}"؟${cascadeWarning} لا يمكن التراجع عن ذلك.`
    );
    if (!ok) return;

    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/assessments?id=${encodeURIComponent(assessment.id)}&submissions=${assessment.submissions_count}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        setFeedback({ kind: "error", text: await readError(response, "مقدرناش نحذف الواجب.") });
        return;
      }
      const body = (await response.json().catch(() => ({}))) as {
        file_cleanup_warning?: boolean;
        deleted_submissions?: number;
      };
      setAssessments((prev) => prev.filter((a) => a.id !== assessment.id));
      setFeedback({
        kind: body.file_cleanup_warning ? "error" : "success",
        text: body.file_cleanup_warning
          ? "الواجب والتسليمات اتمسحوا، بس مقدرناش ننضّف بعض الملفات المخزنة."
          : body.deleted_submissions
            ? `تم حذف الواجب و${toArabicDigits(body.deleted_submissions)} تسليمًا مرتبطًا به.`
            : "اتحذف الواجب.",
      });
      router.refresh();
    } catch {
      setFeedback({ kind: "error", text: "مفيش اتصال. جرّب تاني." });
    } finally {
      setBusy(false);
    }
  }

  const now = Date.now();

  return (
    <div className="space-y-6">
      {feedback ? (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            feedback.kind === "error" ? "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]" : "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]"
          )}
        >
          {feedback.kind === "error" ? (
            <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <DemoIcon name="checkCircle" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="إخفاء الرسالة"
            className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-[12px] opacity-70 hover:opacity-100"
          >
            <DemoIcon name="x" size={16} aria-hidden="true" />
          </button>
        </p>
      ) : null}

      <section className="nz-magic-spot bg-[linear-gradient(120deg,#0a2154,#1457e6_75%,#0bb39a_140%)] flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-5 py-4 text-white" aria-label="التسليم الإلكتروني">
        <div>
          <h2 className="text-base font-extrabold">النتيجة بتتعلم وتروح فين؟</h2>
          <p className="mt-0.5 text-sm text-white/75">الاختياري بيتصحح تلقائيًا فور التسليم، والمقالي إنت بتحط درجته. افتح «النتائج والاعتماد» واعتمد الدرجة؛ بعدها تظهر للطالب في «درجاتك عند مدرسك» وتنضاف لتقاريرك ومتوسطات المجموعة.</p>
        </div>
      </section>

      <SectionCard
        title={`التقييمات (${toArabicDigits(assessments.length)})`}
        subtitle="المدة وعدد الأسئلة والموديل والتسليمات الإلكترونية في جدول واحد"
        icon="clipboard"
        tone="blue"
        ariaLabel="قائمة الواجبات"
        action={
          <button type="button" className="nz-btn nz-sm px-3.5 py-2" onClick={openCreate}>
            <DemoIcon name="plus" size={16} aria-hidden="true" />
            واجب جديد
          </button>
        }
      >

        {assessments.length > 0 ? (
          <div className="nz-tbl-wrap nz-assessments-tbl" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">العنوان</th>
                  <th scope="col">حالة النشر</th>
                  <th scope="col">النوع</th>
                  <th scope="col">المجموعة</th>
                  <th scope="col">الدرجة</th>
                  <th scope="col">الموعد النهائي</th>
                  <th scope="col">نموذج الإجابة</th>
                  <th scope="col">التسليمات</th>
                  <th scope="col"><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {assessments.map((assessment) => {
                  const expired =
                    assessment.deadline !== null && new Date(assessment.deadline).getTime() < now;
                  return (
                    <tr key={assessment.id}>
                      <td data-label="العنوان"><span className="flex items-center gap-2.5 font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]"><IconTile icon="clipboard" tone="blue" size="sm" />{assessment.title}</span></td>
                      <td data-label="حالة النشر">
                        {assessment.published_at ? (
                          <StatusPill tone="success">منشور للطلاب</StatusPill>
                        ) : (
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <StatusPill tone="amber">مسودة: لسه ما اتنشرش للطلاب</StatusPill>
                            <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                              {toArabicDigits(assessment.questions_count ?? 0)} سؤال محفوظ
                            </span>
                          </span>
                        )}
                      </td>
                      <td data-label="النوع">
                        <StatusPill tone="blue" dot={false}>{TYPE_LABELS[assessment.type]}</StatusPill>
                      </td>
                      <td data-label="المجموعة">
                        {assessment.group_id
                          ? groupNameById.get(assessment.group_id) ?? "—"
                          : "كل المجموعات"}
                      </td>
                      <td data-label="الدرجة">{toArabicDigits(assessment.total_marks)}</td>
                      <td data-label="الموعد النهائي">
                        {assessment.deadline ? (
                          <span className={expired ? "text-danger-700" : ""}>
                            {formatDateTimeAr(assessment.deadline)}
                            {expired ? " (منتهٍ)" : ""}
                          </span>
                        ) : (
                          "بدون موعد"
                        )}
                      </td>
                      <td data-label="نموذج الإجابة">
                        {assessment.mark_scheme_url ? (
                          // سطر واحد: عنصرين فوق بعض كانوا بيعملوا صف طويل ومزدحم
                          // في عمود ضيق، والقارئ محتاج يعرف حالة النموذج في نظرة.
                          <span className="inline-flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs text-[light-dark(#334155,#c3d2ea)]">
                              <DemoIcon name="doc" size={14} className="text-[light-dark(#1457e6,#8db4ff)]" aria-hidden="true" />
                              مرفوع
                            </span>
                            <StatusPill tone={assessment.has_rubric ? "success" : "amber"}>
                              {assessment.has_rubric ? "اتحلّل" : "بيتحلّل"}
                            </StatusPill>
                          </span>
                        ) : (
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">غير مرفوع</span>
                        )}
                      </td>
                      <td data-label="التسليمات">
                        <span className="font-extrabold">{toArabicDigits(assessment.submissions_count)}</span>
                        {(assessment.pending_approval_count ?? 0) > 0 ? <span className="block text-xs font-bold text-[light-dark(#92600d,#f2c169)]">{toArabicDigits(assessment.pending_approval_count ?? 0)} مستني اعتمادك</span> : null}
                        {(assessment.approved_count ?? 0) > 0 ? <span className="block text-xs font-bold text-[light-dark(#14663a,#7fe3ae)]">{toArabicDigits(assessment.approved_count ?? 0)} معتمدة في التقرير</span> : null}
                      </td>
                      <td data-label="إجراءات">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/dashboard/assessments/${assessment.id}/attempts`}
                            className="nz-magic-shine inline-flex min-h-11 items-center gap-1.5 rounded-[12px] bg-[linear-gradient(120deg,#1457e6,#0bb39a)] px-3 text-xs font-extrabold text-white"
                            title="النتائج والاعتماد"
                            aria-label={`نتائج واعتماد ${assessment.title}`}
                          >
                            <DemoIcon name="bars" size={14} aria-hidden="true" />
                            النتائج والاعتماد
                          </Link>
                          <Link
                            href={`/dashboard/assessments/${assessment.id}/questions`}
                            className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#334155,#c3d2ea)] hover:bg-[light-dark(#f5f8fd,#16243f)]"
                            title={assessment.published_at ? "أسئلة الاختبار" : "ضيف الأسئلة وانشر للطلاب"}
                            aria-label={assessment.published_at ? `أسئلة ${assessment.title}` : `إضافة أسئلة ونشر ${assessment.title}`}
                          >
                            <DemoIcon name="listChecks" size={14} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#334155,#c3d2ea)] hover:bg-[light-dark(#f5f8fd,#16243f)]"
                            onClick={() => openEdit(assessment)}
                            aria-label={`تعديل ${assessment.title}`}
                          >
                            <DemoIcon name="pen" size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-danger-50 hover:text-danger-700 disabled:opacity-40"
                            onClick={() => void deleteAssessment(assessment)}
                            disabled={busy}
                            title={
                              assessment.submissions_count > 0
                                ? "الواجب ده هيتحذف مع تسليماته ودرجاته نهائيًا"
                                : undefined
                            }
                            aria-label={`حذف ${assessment.title}`}
                          >
                            <DemoIcon name="trash" size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="clipboard" tone="blue" title="لسه مفيش واجبات" body="اعمل أول تقييم إلكتروني لمجموعة، حدد وقته وعدد أسئلته، وبعدين ضيف الأسئلة والموديل." />
        )}
      </SectionCard>

      {form ? (
        <Modal title={form.id ? "تعديل الواجب" : "واجب جديد"} onClose={closeModal}>
          <form onSubmit={submitForm} className="space-y-4" noValidate>
            <div>
              <label htmlFor="assessment-title" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                العنوان
              </label>
              <input
                id="assessment-title"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                placeholder="مثال: واجب الباب الأول - التفاضل"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                disabled={busy}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="assessment-type" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  النوع
                </label>
                <select
                  id="assessment-type"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as AssessmentType })}
                  disabled={busy}
                >
                  {(Object.keys(TYPE_LABELS) as AssessmentType[]).map((type) => (
                    <option key={type} value={type}>
                      {TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="assessment-marks" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  الدرجة الكلية
                </label>
                <input
                  id="assessment-marks"
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  placeholder="20"
                  value={form.total_marks}
                  onChange={(e) => setForm({ ...form, total_marks: e.target.value })}
                  disabled={busy}
                  required
                />
              </div>
              <div>
                <label htmlFor="assessment-answer-mode" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  شكل الأسئلة
                </label>
                <select
                  id="assessment-answer-mode"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={form.answer_mode}
                  onChange={(e) =>
                    setForm({ ...form, answer_mode: e.target.value as "mcq" | "mcq_essay" })
                  }
                  disabled={busy}
                >
                  {(Object.keys(ANSWER_MODE_LABELS) as ("mcq" | "mcq_essay")[]).map((mode) => (
                    <option key={mode} value={mode}>
                      {ANSWER_MODE_LABELS[mode]}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
                  {form.answer_mode === "mcq_essay"
                    ? "ضيف أسئلة مقالية من صفحة الأسئلة بسطر «مقالي: نص السؤال [5]»، والطالب هيكتب إجابة كل مقالي وتوصلك لتصححها بنفسك بدرجتها — الاختياري بس اللي بيتصحح آليًا."
                    : "الطالب هيسلّم اختيار من متعدد بس."}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="assessment-group" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  المجموعة
                </label>
                <select
                  id="assessment-group"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={form.group_id}
                  onChange={(e) => setForm({ ...form, group_id: e.target.value })}
                  disabled={busy}
                >
                  <option value="">اختار المجموعة</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="assessment-deadline" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  الموعد النهائي (اختياري)
                </label>
                <input
                  id="assessment-deadline"
                  type="datetime-local"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="assessment-duration" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">مدة الحل بالدقائق</label>
                <input id="assessment-duration" type="number" min={1} max={600} dir="ltr" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })} disabled={busy} required />
              </div>
              <div>
                <label htmlFor="assessment-count" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">عدد الأسئلة</label>
                <input id="assessment-count" type="number" min={1} max={500} dir="ltr" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm" value={form.expected_question_count} onChange={(e) => setForm({ ...form, expected_question_count: e.target.value })} disabled={busy} required />
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">ملف موديل إجابة عام (اختياري)</span>
              <input
                ref={schemeInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                onChange={handleSchemeChange}
                disabled={busy}
              />

              {form.new_scheme_file ? (
                <div className="flex items-center gap-3 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3 py-2">
                  <DemoIcon name="doc" size={18} className="shrink-0 text-[light-dark(#1457e6,#8db4ff)]" aria-hidden="true" />
                  <span dir="ltr" className="min-w-0 flex-1 truncate text-left text-sm text-[light-dark(#0a1e46,#f2f6ff)]">
                    {form.new_scheme_file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, new_scheme_file: null })}
                    disabled={busy}
                    aria-label="إلغاء الملف الجديد"
                    className="flex size-11 items-center justify-center rounded-[12px] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-danger-50 hover:text-danger-700"
                  >
                    <DemoIcon name="x" size={16} aria-hidden="true" />
                  </button>
                </div>
              ) : form.existing_scheme && !form.remove_scheme ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3 py-2">
                  <DemoIcon name="doc" size={18} className="shrink-0 text-[light-dark(#1457e6,#8db4ff)]" aria-hidden="true" />
                  <span className="flex-1 text-sm text-[light-dark(#334155,#c3d2ea)]">يوجد نموذج إجابة مرفوع.</span>
                  <button
                    type="button"
                    className="nz-ghost-btn px-2.5 py-1.5"
                    onClick={() => schemeInputRef.current?.click()}
                    disabled={busy}
                  >
                    استبدال
                  </button>
                  <button
                    type="button"
                    className="nz-ghost-btn px-2.5 py-1.5 text-danger-700"
                    onClick={() => setForm({ ...form, remove_scheme: true })}
                    disabled={busy}
                  >
                    إزالة
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => schemeInputRef.current?.click()}
                  disabled={busy}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-[light-dark(#cbd6ea,#3a5480)] bg-[light-dark(#ffffff,#131e33)] px-4 py-4 text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] hover:border-[#1457e6] hover:text-[light-dark(#0d43b8,#9dc2ff)]"
                >
                  <DemoIcon name="paperclip" size={16} aria-hidden="true" />
                  {form.remove_scheme ? "اختار نموذج جديد (أو احفظ عشان تشيله)" : "ارفع نموذج الإجابة"}
                </button>
              )}
              <p className="mt-1.5 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                الواجب والكويز والامتحان كلهم إلكتروني. الاختياري بيتصحح تلقائيًا، والمقالي بدرجته وانت اللي بتصححه. تقدر تكتب موديل كل سؤال بسطر «موديل: ...» في صفحة الأسئلة، وملف الموديل العام اختياري.
              </p>
            </div>

            {modalError ? (
              <p
                role="alert"
                className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"
              >
                <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{modalError}</span>
              </p>
            ) : null}

            <div className="flex gap-2">
              <button type="submit" className="nz-btn nz-sm flex-1 py-2.5" disabled={busy}>
                {busy ? (
                  <>
                    <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
                    بيتحفظ...
                  </>
                ) : form.id ? (
                  "حفظ التعديل"
                ) : (
                  "احفظ المسودة وكمل الأسئلة"
                )}
              </button>
              <button type="button" className="nz-ghost-btn px-5" onClick={closeModal} disabled={busy}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
    }
