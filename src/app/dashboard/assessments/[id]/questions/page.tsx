import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ListChecks } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import QuestionsEditor from "@/components/dashboard/QuestionsEditor";

export const dynamic = "force-dynamic";

export default async function AssessmentQuestionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await requirePermission("assessments.manage");
  const admin = createAdminClient();

  const { data: assessment } = await admin
    .from("assessments")
    .select("id, title, type, answer_mode, total_marks, group_id")
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!assessment) notFound();

  const { data: questions } = await admin
    .from("assessment_questions")
    .select("id, position, prompt, options, correct_index, points")
    .eq("assessment_id", id)
    .order("position", { ascending: true });

  const { count } = await admin
    .from("assessment_attempts")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", id);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ListChecks}
        tone="blue"
        title="أسئلة الاختبار"
        subtitle={assessment.title as string}
        actions={
          <Link href="/dashboard/assessments" className="btn-secondary px-4 py-2 text-sm">
            <ArrowRight size={15} /> رجوع للواجبات
          </Link>
        }
      />

      <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <span className="text-ink-soft">
          شكل الأسئلة:{" "}
          <span className="font-semibold text-ink">
            {assessment.answer_mode === "mcq_essay" ? "اختيار من متعدد + تعليل مكتوب" : "اختيار من متعدد"}
          </span>
        </span>
        <span className="text-ink-soft">
          عدد الأسئلة: <span className="font-semibold text-ink">{questions?.length ?? 0}</span>
        </span>
        <span className="text-ink-soft">
          تسليمات: <span className="font-semibold text-ink">{count ?? 0}</span>
        </span>
        {(count ?? 0) > 0 ? (
          <Link href={`/dashboard/assessments/${id}/attempts`} className="btn-secondary px-3 py-1.5 text-xs">
            راجع تسليمات الطلبة
          </Link>
        ) : null}
      </div>

      <QuestionsEditor
        assessmentId={id}
        initialQuestions={(questions ?? []) as {
          id: string;
          position: number;
          prompt: string;
          options: string[];
          correct_index: number;
          points: number;
        }[]}
      />
    </div>
  );
}
