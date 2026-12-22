import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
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
      <div className="mx-auto w-full max-w-3xl px-4 py-6"><div className="card p-6 text-sm leading-7 text-slate-700">
        حسابك مش مربوط بصف عند مدرس، فالاختبارات مش متاحة. كلّم مدرسك يضيفك.
        <div className="mt-3">
          <Link href="/student" className="btn-ghost px-4 py-2 text-sm">
            <ArrowRight size={15} /> رجوع
          </Link>
        </div>
      </div></div>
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
      <div className="mx-auto w-full max-w-3xl px-4 py-6"><div className="card p-6 text-sm leading-7 text-slate-700">
        الاختبار ده لسه مفيش فيه أسئلة.
        <div className="mt-3">
          <Link href="/student" className="btn-ghost px-4 py-2 text-sm">
            <ArrowRight size={15} /> رجوع
          </Link>
        </div>
      </div></div>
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
    <div className="content-print-guard mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{assessment.title as string}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {questions.length} سؤال ·{" "}
            {assessment.answer_mode === "mcq_essay" ? "اختيار من متعدد + تعليل" : "اختيار من متعدد"}
            {assessment.deadline
              ? ` · آخر ميعاد ${new Date(assessment.deadline as string).toLocaleString("ar-EG")}`
              : ""}
          </p>
        </div>
        <Link href="/student" className="btn-ghost px-4 py-2 text-sm">
          <ArrowRight size={15} /> رجوع
        </Link>
      </div>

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
    </div>
  );
}
