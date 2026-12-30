import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import AttemptsReview from "@/components/dashboard/AttemptsReview";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";

export default async function AssessmentAttemptsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ subject?: string; language?: string }>;
}) {
  const { id } = await params;
  const auth = await requirePermission("assessments.manage");
  const subjectViolation = await teacherSubjectPageViolation(
    auth.teacherId,
    await searchParams
  );
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice
        title="النتائج والاعتماد"
        message={subjectViolation}
        backHref={`/dashboard/assessments/${id}/attempts`}
      />
    );
  }
  const admin = createAdminClient();

  const { data: assessment } = await admin
    .from("assessments")
    .select("id, title, answer_mode")
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!assessment) notFound();

  return (
    <div className="space-y-5">
      <PageHeader
        icon="clipboard"
        title="النتائج والاعتماد"
        subtitle={`${assessment.title as string} — الاختياري اتصحح تلقائيًا؛ صحّح المقالي واعتمد، فتظهر الدرجة للطالب وتنضاف للتقرير.`}
        actions={
          <Link href={`/dashboard/assessments/${id}/questions`} className="nz-ghost-btn px-4 py-2 text-sm">
            <DemoIcon name="arrowR" size={15} /> رجوع للأسئلة
          </Link>
        }
      />
      <AttemptsReview assessmentId={id} />
    </div>
  );
}
