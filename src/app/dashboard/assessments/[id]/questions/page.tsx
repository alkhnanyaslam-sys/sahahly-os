import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import QuestionsEditor from "@/components/dashboard/QuestionsEditor";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";
import { lockedSubjectForTeacherPage } from "@/lib/teacher-subject-lock";
import { loadAssessmentReviewQuestions } from "@/lib/assessment-review";
import { buildExplanation } from "@/lib/explanation-core";

export const dynamic = "force-dynamic";

export default async function AssessmentQuestionsPage({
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
        title="أسئلة الاختبار"
        message={subjectViolation}
        backHref={`/dashboard/assessments/${id}/questions`}
      />
    );
  }
  const admin = createAdminClient();

  const { data: assessment } = await (admin as any)
    .from("assessments")
    .select("id, title, type, answer_mode, total_marks, group_id, duration_minutes, expected_question_count, published_at")
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!assessment) notFound();

  const lockedSubject = (await lockedSubjectForTeacherPage(auth.teacherId)) ?? "";
  const loaded = await loadAssessmentReviewQuestions(admin, id);
  const questions = loaded.questions.map((question) => {
    const bank = question.bank_question_id
      ? loaded.bankById.get(question.bank_question_id)
      : undefined;
    const options = Array.isArray(question.options)
      ? question.options.filter((option): option is string => typeof option === "string")
      : [];
    return {
      ...question,
      options,
      explanation: buildExplanation({
        explanation: question.explanation?.trim() ? question.explanation : bank?.explanation,
        modelAnswer: question.model_answer,
        options,
        correctIndex: question.correct_index,
        topic: bank?.topic,
        subject: bank?.subject ?? lockedSubject,
        format: question.question_type === "essay" ? "essay" : "mcq",
      }).text,
    };
  });

  const { count } = await admin
    .from("assessment_attempts")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", id);

  return (
    <div className="space-y-5">
      <PageHeader
        icon="clipboard"
        title="أسئلة الاختبار"
        subtitle={assessment.title as string}
        actions={
          <Link href="/dashboard/assessments" className="nz-ghost-btn px-4 py-2 text-sm">
            <DemoIcon name="arrowR" size={15} /> رجوع للواجبات
          </Link>
        }
      />

      <div className="nz-tcard flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <span className="text-[light-dark(#334155,#c3d2ea)]">
          شكل الأسئلة:{" "}
          <span className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
            {assessment.answer_mode === "mcq_essay" ? "اختياري + مقالي" : "اختيار من متعدد"}
          </span>
        </span>
        <span className="text-[light-dark(#334155,#c3d2ea)]">
          عدد الأسئلة: <span className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{questions?.length ?? 0}</span>
        </span>
        <span className="text-[light-dark(#334155,#c3d2ea)]">
          تسليمات: <span className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{count ?? 0}</span>
        </span>
        {(count ?? 0) > 0 ? (
          <Link href={`/dashboard/assessments/${id}/attempts`} className="nz-ghost-btn px-3 py-1.5 text-xs">
            راجع تسليمات الطلبة
          </Link>
        ) : null}
      </div>

      <QuestionsEditor
        assessmentId={id}
        lockedSubject={lockedSubject}
        initialPublishedAt={(assessment.published_at as string | null) ?? null}
        expectedQuestionCount={(assessment.expected_question_count as number | null) ?? null}
        initialQuestions={questions as unknown as {
          id: string;
          position: number;
          prompt: string;
          options: string[];
          correct_index: number | null;
          points: number;
          question_type: "mcq" | "essay";
          model_answer?: string | null;
          explanation?: string | null;
          bank_question_id?: string | null;
        }[]}
      />
    </div>
  );
}
