import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import AssessmentsManager, {
  type ManagerAssessment,
  type ManagerAssessmentGroup,
} from "@/components/dashboard/AssessmentsManager";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";

const ASSESSMENTS_LIMIT = 200;

export default async function AssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("assessments.manage");
  // قفل المادة: رابط بمادة/لغة تانية ما يعرضش أي بيانات.
  const subjectViolation = await teacherSubjectPageViolation(auth.teacherId, await searchParams);
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice
        title="التقييمات والنتائج"
        message={subjectViolation}
        backHref="/dashboard/assessments"
      />
    );
  }
  const admin = createAdminClient();
  const teacherId = auth.teacherId;

  const [groupsResult, assessmentsResult] = await Promise.all([
    admin
      .from("groups")
      .select("id, name, grade_level")
      .eq("teacher_id", teacherId)
      .order("name", { ascending: true }),
    (admin as any)
      .from("assessments")
      .select(
        "id, group_id, title, type, total_marks, mark_scheme_url, ai_rubric, deadline, answer_mode, duration_minutes, expected_question_count, published_at, created_at"
      )
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .limit(ASSESSMENTS_LIMIT),
  ]);

  const assessmentRows = assessmentsResult.data ?? [];
  const assessmentIds = assessmentRows.map((a: any) => a.id as string);

  const submissionCounts = new Map<string, number>();
  const submissionPageSize = 500;
  if (assessmentIds.length > 0) {
    for (let offset = 0; ; offset += submissionPageSize) {
      const { data: submissionRows, error: submissionError } = await admin
        .from("submissions")
        .select("assessment_id, id")
        .in("assessment_id", assessmentIds)
        .order("assessment_id", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + submissionPageSize - 1);

      if (submissionError) {
        throw new Error("مقدرناش نحمّل أعداد التسليمات.");
      }

      for (const row of submissionRows ?? []) {
        submissionCounts.set(row.assessment_id, (submissionCounts.get(row.assessment_id) ?? 0) + 1);
      }

      if (!submissionRows || submissionRows.length < submissionPageSize) break;
    }
  }

  const pendingCounts = new Map<string, number>();
  const approvedCounts = new Map<string, number>();
  if (assessmentIds.length > 0) {
    const { data: attemptRows } = await admin.from("assessment_attempts")
      .select("assessment_id, status").in("assessment_id", assessmentIds)
      .in("status", ["submitted", "approved"]).limit(10000);
    for (const row of attemptRows ?? []) {
      submissionCounts.set(row.assessment_id, (submissionCounts.get(row.assessment_id) ?? 0) + 1);
      const target = row.status === "approved" ? approvedCounts : pendingCounts;
      target.set(row.assessment_id, (target.get(row.assessment_id) ?? 0) + 1);
    }
  }
  const questionCounts = new Map<string, number>();
  if (assessmentIds.length > 0) {
    for (let offset = 0; ; offset += submissionPageSize) {
      const { data: questionRows, error: questionError } = await admin
        .from("assessment_questions")
        .select("assessment_id, id")
        .in("assessment_id", assessmentIds)
        .order("assessment_id", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + submissionPageSize - 1);
      if (questionError) throw new Error("مقدرناش نحمّل أعداد أسئلة التقييمات.");
      for (const row of questionRows ?? []) {
        questionCounts.set(row.assessment_id, (questionCounts.get(row.assessment_id) ?? 0) + 1);
      }
      if (!questionRows || questionRows.length < submissionPageSize) break;
    }
  }

  const groups: ManagerAssessmentGroup[] = (groupsResult.data ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    grade_level: group.grade_level,
  }));

  const assessments: ManagerAssessment[] = assessmentRows.map((assessment: any) => ({
    id: assessment.id,
    group_id: assessment.group_id,
    title: assessment.title,
    type: assessment.type,
    total_marks: Number(assessment.total_marks),
    mark_scheme_url: assessment.mark_scheme_url,
    has_rubric: Boolean(assessment.ai_rubric),
    deadline: assessment.deadline,
    created_at: assessment.created_at,
    submissions_count: submissionCounts.get(assessment.id) ?? 0,
    answer_mode: assessment.answer_mode === "mcq_essay" ? "mcq_essay" : "mcq",
    duration_minutes: assessment.duration_minutes ?? null,
    expected_question_count: assessment.expected_question_count ?? null,
    published_at: assessment.published_at ?? null,
    questions_count: questionCounts.get(assessment.id) ?? 0,
    pending_approval_count: pendingCounts.get(assessment.id) ?? 0,
    approved_count: approvedCounts.get(assessment.id) ?? 0,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon="doc"
        title="التقييمات والنتائج"
        subtitle="الاختياري بيتصحح تلقائيًا، والمقالي بدرجته عندك. اعتمد النتيجة فتظهر للطالب وتنضاف لتقريره."
        actions={
          <>
            <Link href="/dashboard/bank-paper" className="nz-btn nz-sm px-4">
              <DemoIcon name="doc" size={16} aria-hidden="true" />
              اعمل ورقة أسئلة
            </Link>
            <Link href="/dashboard/exam-generator" className="nz-ghost-btn px-4">
              <DemoIcon name="spark" size={16} aria-hidden="true" />
              مولّد الامتحانات الموازية
            </Link>
          </>
        }
      />

      <AssessmentsManager
        teacherId={teacherId}
        groups={groups}
        assessments={assessments}
      />
    </div>
  );
                                                              }
