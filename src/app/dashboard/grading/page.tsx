import { ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import RetryGradingButton from "@/components/dashboard/RetryGradingButton";
import type { SubmissionStatus } from "@/types/database";
import PageHeader from "@/components/dashboard/PageHeader";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { sweepStaleSubmissions } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

type FilterKey = "needs_review" | "pending_ai" | "approved" | "all";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "needs_review", label: "بانتظار المراجعة" },
  { key: "pending_ai", label: "بيتصحح آليًا" },
  { key: "approved", label: "اللي اتعتمد" },
  { key: "all", label: "الكل" },
];

const STATUS_BADGES: Record<SubmissionStatus, { label: string; tone: "amber" | "blue" | "success" }> = {
  pending_ai: { label: "بيتصحح آليًا", tone: "amber" },
  needs_review: { label: "بانتظار المراجعة", tone: "blue" },
  approved: { label: "معتمد", tone: "success" },
  sent_to_parent: { label: "أُرسل لولي الأمر", tone: "success" },
};

function parseFilter(value: string | undefined): FilterKey {
  return FILTERS.some((f) => f.key === value) ? (value as FilterKey) : "needs_review";
}

export default async function GradingQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // أي ورقة علّقت في التصحيح الآلي أكتر من ربع ساعة بتظهر هنا مراجعة يدوية بسبب واضح.
  await sweepStaleSubmissions().catch(() => undefined);

  const auth = await requirePermission("grading.review");
  const { status } = await searchParams;
  const filter = parseFilter(status);
  const admin = createAdminClient();

  const { data: assessments } = await admin
    .from("assessments")
    .select("id, title, total_marks")
    .eq("teacher_id", auth.teacherId);

  const assessmentMap = new Map((assessments ?? []).map((a) => [a.id, a]));
  const assessmentIds = Array.from(assessmentMap.keys());

  let submissions: Array<{
    id: string;
    assessment_id: string;
    student_id: string;
    status: SubmissionStatus;
    ai_score: number | null;
    final_score: number | null;
    submitted_at: string;
  }> = [];

  if (assessmentIds.length > 0) {
    let query = admin
      .from("submissions")
      .select("id, assessment_id, student_id, status, ai_score, final_score, submitted_at")
      .in("assessment_id", assessmentIds)
      .order("submitted_at", { ascending: filter === "needs_review" || filter === "pending_ai" })
      .limit(100);

    if (filter === "approved") {
      query = query.in("status", ["approved", "sent_to_parent"]);
    } else if (filter !== "all") {
      query = query.eq("status", filter);
    }

    const { data } = await query;
    submissions = data ?? [];
  }

  // القائمة فاضية؟ نعدّ اللي في التابات التانية، عشان الشاشة ما تبقاش فاضية
  // والمدرس عنده ورق فعلًا في تاب تاني ومش عارف.
  let otherCounts: { all: number; needs_review: number; pending_ai: number; approved: number } | null = null;
  if (submissions.length === 0 && assessmentIds.length > 0) {
    const { data: statusRows } = await admin
      .from("submissions")
      .select("status")
      .in("assessment_id", assessmentIds)
      .limit(2000);
    const rows = statusRows ?? [];
    otherCounts = {
      all: rows.length,
      needs_review: rows.filter((row) => row.status === "needs_review").length,
      pending_ai: rows.filter((row) => row.status === "pending_ai").length,
      approved: rows.filter((row) => row.status === "approved" || row.status === "sent_to_parent").length,
    };
  }

  const studentIds = Array.from(new Set(submissions.map((s) => s.student_id)));
  const { data: students } =
    studentIds.length > 0
      ? await admin.from("students").select("id, name, student_code").in("id", studentIds)
      : { data: null };
  const studentMap = new Map((students ?? []).map((s) => [s.id, s]));

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ClipboardCheck}
        tone="amber"
        title="التصحيح اليدوي"
        subtitle="أوراق خط اليد اللي صححها الذكاء الاصطناعي: راجعها وعدّل الدرجات واعتمدها قبل ما توصل لأولياء الأمور."
      />

      <nav aria-label="تصفية الأوراق" className="tabs">
        {FILTERS.map((item) => {
          const active = item.key === filter;
          return (
            <Link
              key={item.key}
              href={`/dashboard/grading?status=${item.key}`}
              aria-current={active ? "page" : undefined}
              className={active ? "tab border-[var(--primary)] font-bold text-[var(--primary-hover)]" : "tab"}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <SectionCard title="الأوراق" subtitle="تصحيح خط اليد بالذكاء الاصطناعي — اعتمادك قبل الإرسال لولي الأمر" icon={ClipboardCheck} tone="amber">
        {submissions.length > 0 ? (
          <div className="table-wrap rounded-none border-0">
            <table className="table-clean tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">الواجب / الامتحان</th>
                  <th scope="col">الدرجة</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">وقت التسليم</th>
                  <th scope="col"><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((item) => {
                  const student = studentMap.get(item.student_id);
                  const assessment = assessmentMap.get(item.assessment_id);
                  const badge = STATUS_BADGES[item.status];
                  const score = item.final_score ?? item.ai_score;
                  const canOpen = item.status !== "pending_ai";

                  return (
                    <tr key={item.id}>
                      <td>
                        <span className="flex items-center gap-2.5">
                          <AvatarInitials name={student?.name ?? "طالب"} tone="amber" />
                          <span>
                            <span className="block font-extrabold text-ink">{student?.name ?? "—"}</span>
                            {student ? (
                              <span dir="ltr" className="block text-right text-xs text-ink-muted">
                                {student.student_code}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </td>
                      <td>{assessment?.title ?? "—"}</td>
                      <td>
                        {score !== null && assessment ? (
                          <StatusPill tone="blue" dot={false}>{`${score} / ${assessment.total_marks}`}</StatusPill>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                      </td>
                      <td>{formatDateTimeAr(item.submitted_at)}</td>
                      <td className="text-left">
                        {canOpen ? (
                          <Link
                            href={`/dashboard/grading/${item.id}`}
                            className={
                              item.status === "needs_review"
                                ? "btn-primary px-3 py-1.5"
                                : "btn-secondary px-3 py-1.5"
                            }
                          >
                            {item.status === "needs_review" ? "مراجعة" : "عرض"}
                          </Link>
                        ) : (
                          <RetryGradingButton
                            submissionId={item.id}
                            submittedAt={item.submitted_at}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          otherCounts && otherCounts.all > 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              tone="amber"
              title={`مفيش أوراق في «${FILTERS.find((item) => item.key === filter)?.label}» دلوقتي`}
              body={`عندك ${formatNumber(otherCounts.all)} ورقة في «الكل»: ${formatNumber(otherCounts.needs_review)} بانتظار المراجعة، و${formatNumber(otherCounts.pending_ai)} بيتصححوا آليًا، و${formatNumber(otherCounts.approved)} معتمدة.`}
              action={
                <Link href="/dashboard/grading?status=all" className="btn-secondary inline-flex">
                  افتح «الكل»
                </Link>
              }
            />
          ) : (
            <EmptyState icon={ClipboardCheck} tone="teal" title="مفيش أوراق مصحّحة لسه" body="أول ورقة الطالب يسلّمها وتتصحح هتظهر هنا لاعتمادك." />
          )
        )}
      </SectionCard>
    </div>
  );
                      }
