import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import QuizRunner from "@/components/student/QuizRunner";
import SensitiveScreenGuard from "@/components/student/SensitiveScreenGuard";
import { membershipsForStudent } from "@/lib/student-teachers";
import {
  buildAssessmentReview,
  loadAssessmentReviewQuestions,
  recordAssessmentMistakes,
} from "@/lib/assessment-review";

export const dynamic = "force-dynamic";

export default async function StudentAssessmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data: assessment } = await (admin as any)
    .from("assessments")
    .select("id, title, type, teacher_id, group_id, deadline, answer_mode, duration_minutes, archived_at, published_at")
    .eq("id", id).maybeSingle();
  if (!assessment || assessment.archived_at || !assessment.published_at) notFound();
  const memberships = await membershipsForStudent(student.userId).catch(() => []);
  const membership = memberships.find((row) => row.groupId === assessment.group_id && row.isActive);
  if (!membership) {
    return (
      <PageShell width="focus">
        <div className="empty"><div className="em"><DemoIcon name="clipboard" /></div><h3>التقييم ده مش لمجموعتك</h3><p>افتح «واجبات وكويزات مدرسيني» وهتلاقي كل مدرس ومجموعته وكودك عنده.</p><Link href="/student/homework" className="btn line" style={{ textDecoration: "none" }}>رجوع لمدرسيني</Link></div>
      </PageShell>
    );
  }

  const [{ data: questions }, { data: attempt }] = await Promise.all([
    admin
      .from("assessment_questions")
      .select("id, position, prompt, options, points, question_type, image_path")
      .eq("assessment_id", id)
      .order("position", { ascending: true }),
    (admin as any)
      .from("assessment_attempts")
      .select("answers, essay_answers, essay_scores, mcq_score, justify_text, score, max_score, status, submitted_at, teacher_note, started_at")
      .eq("assessment_id", id)
      .eq("student_id", student.userId)
      .maybeSingle(),
  ]);

  if (!questions || questions.length === 0) {
    return (
      <PageShell width="focus">
<div className="empty"><div className="em"><DemoIcon name="clipboard" /></div><h3>الاختبار ده لسه مفيش فيه أسئلة</h3><p>ارجع بعدين أو كلّم مدرسك.</p><Link href="/student/homework" className="btn line" style={{ textDecoration: "none" }}>رجوع لواجباتي</Link></div>
      </PageShell>
    );
  }

  const approved = attempt?.status === "approved";
  const past = attempt && attempt.status !== "in_progress"
    ? {
        answers: (attempt.answers ?? {}) as Record<string, number>,
        essay_answers: (attempt.essay_answers ?? {}) as Record<string, string>,
        // درجات المقالي وملاحظة المدرس ما تظهرش قبل الاعتماد.
        essay_scores: approved ? ((attempt.essay_scores ?? {}) as Record<string, number>) : {},
        mcq_score: attempt.mcq_score === null ? null : Number(attempt.mcq_score),
        justify_text: (attempt.justify_text as string | null) ?? null,
        score: Number(attempt.score),
        max_score: Number(attempt.max_score),
        status: attempt.status as string,
        submitted_at: attempt.submitted_at as string,
        teacher_note: approved ? ((attempt.teacher_note as string | null) ?? null) : null,
      }
    : null;

  // المراجعة الكاملة بعد الاعتماد بس: أخضر صح، أحمر غلط، تفسير لكل
  // سؤال، وغلطات الاختياري في «أخطائي» (ensure: إصلاح رجعي بلا تكرار).
  let review = null;
  if (approved && attempt) {
    const loaded = await loadAssessmentReviewQuestions(admin, id);
    const attemptRow = {
      student_id: student.userId,
      answers: (attempt.answers ?? {}) as Record<string, number>,
      essay_answers: (attempt.essay_answers ?? {}) as Record<string, string>,
      essay_scores: (attempt.essay_scores ?? {}) as Record<string, number>,
    };
    review = buildAssessmentReview({
      questions: loaded.questions,
      bankById: loaded.bankById,
      attempt: attemptRow,
      subject: membership.subject,
    }).review;
    await recordAssessmentMistakes(admin, {
      assessmentId: id,
      attempt: attemptRow,
      subject: membership.subject,
      mode: "ensure",
      preloaded: loaded,
    });
  }

  return (
    <div className="content-print-guard"><PageShell width="focus">
      <div className="back-bar"><Link href="/student/homework" className="back-link" style={{ textDecoration: "none" }}>رجوع لواجبات المدرس</Link></div>
      <div className="page-head"><div><h1>{assessment.title as string}</h1><p>{membership.teacherName} — {membership.subject} — {membership.groupName} • كودك: <b dir="ltr">{membership.studentCode}</b></p><p>{questions.length} سؤال · {assessment.answer_mode === "mcq_essay" ? "اختياري + مقالي" : "اختيار من متعدد"}{assessment.duration_minutes ? ` · مدة الحل ${assessment.duration_minutes} دقيقة` : ""}{assessment.deadline ? ` · آخر ميعاد ${new Date(assessment.deadline as string).toLocaleString("ar-EG")}` : ""}</p></div></div>

      <SensitiveScreenGuard surface="assessment" resourceId={id} label="التقييم محمي">
      <QuizRunner
        assessmentId={id}
        studentCode={membership.studentCode}
        durationMinutes={(assessment.duration_minutes as number | null) ?? null}
        startedAt={(attempt?.started_at as string | null) ?? null}
        title={assessment.title as string}
        needsJustify={assessment.answer_mode === "mcq_essay"}
        questions={await Promise.all(
          ((questions ?? []) as {
            id: string;
            position: number;
            prompt: string;
            options: string[];
            points: number;
            question_type: "mcq" | "essay";
            image_path: string | null;
          }[]).map(async (question) => {
            if (!question.image_path) return { ...question, image_url: null };
            const { data: signed } = await admin.storage
              .from("video-assets")
              .createSignedUrl(question.image_path, 3600);
            return { ...question, image_url: signed?.signedUrl ?? null };
          })
        )}
        attempt={past}
        review={review}
      />
      </SensitiveScreenGuard>
      </PageShell>
    </div>
  );
}
