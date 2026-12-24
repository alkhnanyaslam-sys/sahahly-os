import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardList, Medal } from "lucide-react";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import QuizRunner from "@/components/student/QuizRunner";

export const dynamic = "force-dynamic";

export default async function StudentAssessmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data: row } = await admin
    .from("students")
    .select("id, group_id")
    .eq("portal_user_id", student.userId)
    .maybeSingle<{ id: string; group_id: string | null }>();

  if (!row) {
    return (
      <PageShell width="focus">
        <EmptyState icon={ClipboardList} tone="violet" title="الاختبارات مش متاحة لحسابك" description="حسابك مش مربوط بصف عند مدرس. كلّم مدرسك يضيفك."
          action={<Link href="/student" className="btn-secondary mt-2 px-4"><ArrowRight size={15} aria-hidden="true" /> رجوع للوحة</Link>} />
      </PageShell>
    );
  }

  const { data: assessment } = await admin
    .from("assessments")
    .select("id, title, group_id, deadline, answer_mode, archived_at")
    .eq("id", id)
    .maybeSingle();

  if (!assessment || assessment.archived_at) notFound();
  if (!assessment.group_id || assessment.group_id !== row.group_id) notFound();

  const [{ data: questions }, { data: attempt }] = await Promise.all([
    admin
      .from("assessment_questions")
      .select("id, position, prompt, options, points")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    admin
      .from("assessment_attempts")
      .select("answers, justify_text, score, max_score, status, submitted_at, teacher_note")
      .eq("assessment_id", id)
      .eq("student_id", student.userId)
      .maybeSingle(),
  ]);

  if (!questions || questions.length === 0) {
    return (
      <PageShell width="focus">
        <EmptyState icon={ClipboardList} tone="blue" title="الاختبار ده لسه مفيش فيه أسئلة" description="ارجع بعدين أو كلّم مدرسك."
          action={<Link href="/student" className="btn-secondary mt-2 px-4"><ArrowRight size={15} aria-hidden="true" /> رجوع للوحة</Link>} />
      </PageShell>
    );
  }

  const past = attempt
    ? {
        answers: (attempt.answers ?? {}) as Record<string, number>,
        justify_text: (attempt.justify_text as string | null) ?? null,
        score: Number(attempt.score),
        max_score: Number(attempt.max_score),
        status: attempt.status as string,
        submitted_at: attempt.submitted_at as string,
        teacher_note: (attempt.teacher_note as string | null) ?? null,
      }
    : null;

  return (
    <div className="content-print-guard"><PageShell width="focus" className="space-y-4">
      <PageHeader
        icon={Medal}
        tone="violet"
        eyebrow="اختبار من مدرسك"
        title={assessment.title as string}
        description={`${questions.length} سؤال · ${assessment.answer_mode === "mcq_essay" ? "اختيار من متعدد + تعليل" : "اختيار من متعدد"}${assessment.deadline ? ` · آخر ميعاد ${new Date(assessment.deadline as string).toLocaleString("ar-EG")}` : ""}`}
        actions={<Link href="/student" className="btn-secondary px-4"><ArrowRight size={15} aria-hidden="true" /> رجوع</Link>}
      />

      <QuizRunner
        assessmentId={id}
        title={assessment.title as string}
        needsJustify={assessment.answer_mode === "mcq_essay"}
        questions={(questions ?? []) as {
          id: string;
          position: number;
          prompt: string;
          options: string[];
          points: number;
        }[]}
        attempt={past}
      />
      </PageShell>
    </div>
  );
}
