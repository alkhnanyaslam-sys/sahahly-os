import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import RetryGradingButton from "@/components/dashboard/RetryGradingButton";
import type { SubmissionStatus } from "@/types/database";
import PageHeader from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/dashboard/TeacherUI";
import { sweepStaleSubmissions } from "@/lib/maintenance";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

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
  searchParams: Promise<{ status?: string; subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("grading.review");
  const subjectViolation = await teacherSubjectPageViolation(
    auth.teacherId,
    await searchParams
  );
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice title="مراجعة الأوراق" message={subjectViolation} backHref="/dashboard/grading" />
    );
  }
  // بعد فحص الصلاحية بس، ومقيّدة بمدرس الجلسة: أي ورقة علّقت في التصحيح
  // الآلي أكتر من ربع ساعة بتظهر هنا مراجعة يدوية بسبب واضح.
  await sweepStaleSubmissions(auth.teacherId).catch(() => undefined);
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
    essay_answer: string | null;
  }> = [];

  if (assessmentIds.length > 0) {
    let query = admin
      .from("submissions")
      .select("id, assessment_id, student_id, status, ai_score, final_score, submitted_at, essay_answer")
      .in("assessment_id", assessmentIds)
      .order("submitted_at", { ascending: filter === "needs_review" || filter === "pending_ai" })
      .limit(100);

    if (filter === "approved") {
      query = query.in("status", ["approved", "sent_to_parent"]);
    } else if (filter !== "all") {
      query = query.eq("status", filter);
    }

    const { data } = await query;
    submissions = (data ?? []).map((row) => ({
      ...row,
      essay_answer: typeof row.essay_answer === "string" ? row.essay_answer : null,
    }));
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
        icon="pen"
        title="مراجعة الأوراق"
        subtitle="الذكاء الاصطناعي بيقرأ خط الطالب ويقترح درجة — وانت تعتمد أو تعدّل."
      />

      <nav aria-label="تصفية الأوراق" className="nz-seg-tabs overflow-x-auto">
        {FILTERS.map((item) => {
          const active = item.key === filter;
          return (
            <Link
              key={item.key}
              href={`/dashboard/grading?status=${item.key}`}
              aria-current={active ? "page" : undefined}
              className={active ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* جسم الديمو: شبكة بطاقات ورق بخط مسطر ودرجة مقترحة وزر اعتماد */}
      {submissions.length > 0 ? (
        <div className="nz-g2">
          {submissions.map((item) => {
            const student = studentMap.get(item.student_id);
            const assessment = assessmentMap.get(item.assessment_id);
            const done = item.status === "approved" || item.status === "sent_to_parent";
            const score = item.final_score ?? item.ai_score;
            return (
              <section key={item.id} className="nz-tcard">
                <div style={{ display: "flex", gap: ".6rem", alignItems: "center", flexWrap: "wrap" }}>
                  <b>{student?.name ?? "—"}</b>
                  <span className="nz-pill2 amber">{assessment?.title ?? "ورقة"}</span>
                  {done ? (
                    <span className="nz-pill2 green" style={{ marginInlineStart: "auto" }}>
                      معتمدة: {score ?? "—"}/{assessment?.total_marks ?? "—"}
                    </span>
                  ) : (
                    <span className="nz-pill2 grey" style={{ marginInlineStart: "auto" }}>
                      {STATUS_BADGES[item.status].label}
                    </span>
                  )}
                </div>
                <div className="nz-paper">
                  <DemoIcon name="pen" size={17} className="inline" />{" "}
                  {item.essay_answer?.trim()
                    ? item.essay_answer.trim().length > 220
                      ? `${item.essay_answer.trim().slice(0, 220)}…`
                      : item.essay_answer.trim()
                    : `ورقة إجابة بخط الطالب — سلّمها ${formatDateTimeAr(item.submitted_at)}${student ? ` • كود الطالب ${student.student_code}` : ""}`}
                </div>
                <p className="text-sm" style={{ color: "var(--nz-muted)" }}>
                  درجة مقترحة من الذكاء الاصطناعي:{" "}
                  <b>{item.ai_score === null ? "لسه بيتصحح" : `${item.ai_score}/${assessment?.total_marks ?? "—"}`}</b>
                </p>
                {item.status !== "pending_ai" ? (
                  <Link
                    href={`/dashboard/grading/${item.id}`}
                    className={done ? "nz-ghost-btn" : "nz-btn nz-sm"}
                    style={done ? { marginTop: ".7rem" } : { marginTop: ".7rem", background: "var(--nz-amber-btn, #f59e0b)", boxShadow: "0 8px 18px -8px rgba(242,169,59,.65)" }}
                  >
                    {done ? "تفاصيل الورقة ومراجعة الدرجة" : "تفاصيل الورقة واعتماد الدرجة"}
                  </Link>
                ) : (
                  <div style={{ marginTop: ".7rem" }}>
                    <RetryGradingButton submissionId={item.id} submittedAt={item.submitted_at} />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : otherCounts && otherCounts.all > 0 ? (
        <EmptyState
          icon="clipboard"
          tone="amber"
          title={`مفيش أوراق في «${FILTERS.find((item) => item.key === filter)?.label}» دلوقتي`}
          body={`عندك ${formatNumber(otherCounts.all)} ورقة في «الكل»: ${formatNumber(otherCounts.needs_review)} بانتظار المراجعة، و${formatNumber(otherCounts.pending_ai)} بيتصححوا آليًا، و${formatNumber(otherCounts.approved)} معتمدة.`}
          action={
            <Link href="/dashboard/grading?status=all" className="nz-ghost-btn inline-flex">
              افتح «الكل»
            </Link>
          }
        />
      ) : (
        <EmptyState icon="clipboard" tone="teal" title="مفيش أوراق مصحّحة لسه" body="أول ورقة الطالب يسلّمها وتتصحح هتظهر هنا لاعتمادك." />
      )}
    </div>
  );
                      }
