import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import AttemptsReview from "@/components/dashboard/AttemptsReview";

export const dynamic = "force-dynamic";

export default async function AssessmentAttemptsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await requirePermission("assessments.manage");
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
        icon={ClipboardCheck}
        tone="teal"
        title="مراجعة التسليمات"
        subtitle={assessment.title as string}
        actions={
          <Link href={`/dashboard/assessments/${id}/questions`} className="btn-secondary px-4 py-2 text-sm">
            <ArrowRight size={15} /> رجوع للأسئلة
          </Link>
        }
      />
      <AttemptsReview assessmentId={id} />
    </div>
  );
}
