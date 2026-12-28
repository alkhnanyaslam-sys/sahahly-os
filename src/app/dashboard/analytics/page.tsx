import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { hasPermission, requirePermission } from "@/lib/auth";
import { formatPercentValue, percent } from "@/lib/utils";
import AnalyticsCharts, {
  type AssessmentAveragePoint,
  type WeakQuestion,
  type WeakTopic,
} from "@/components/dashboard/AnalyticsCharts";
import PageHeader from "@/components/dashboard/PageHeader";
import WhatsAppQueueSender from "@/components/dashboard/WhatsAppQueueSender";
import { EmptyState, ProgressBar, SectionCard } from "@/components/dashboard/TeacherUI";
import { currentMonthKey, formatMonthLabel, toArabicDigits } from "@/lib/utils";
import { renderTemplate } from "@/lib/whatsapp-link";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";

const WEAKNESS_THRESHOLD_PERCENT = 50;
const MIN_ANSWERS_FOR_WEAKNESS = 3;
const ASSESSMENTS_LIMIT = 12;

interface QuestionAggregate {
  assessmentId: string;
  questionNumber: number;
  topic: string | null;
  total: number;
  wrong: number;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ assessment?: string; subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("analytics.view");
  const params = await searchParams;
  // إحصاءات مادته بس: طلب مادة/لغة تانية ما يحسبش ولا يعرض حاجة.
  const subjectViolation = await teacherSubjectPageViolation(auth.teacherId, params);
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice
        title="تحليل نقاط الضعف"
        message={subjectViolation}
        backHref="/dashboard/analytics"
      />
    );
  }
  const { assessment: requestedId } = params;
  const admin = createAdminClient();

  const { data: assessments } = await admin
    .from("assessments")
    .select("id, title, total_marks, created_at")
    .eq("teacher_id", auth.teacherId)
    .order("created_at", { ascending: false })
    .limit(ASSESSMENTS_LIMIT);

  const assessmentList = assessments ?? [];
  const assessmentIds = assessmentList.map((a) => a.id);

  if (assessmentIds.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
        icon="target"
          title="تحليل نقاط الضعف"
          subtitle="لسه مفيش واجبات أو امتحانات، فأول ما تصحح أول دفعة تظهر هنا."
        />
        <section className="nz-tcard">
          <EmptyState icon="target" tone="violet" title="لسه مفيش واجبات ولا امتحانات" body="أول ما تصحح أول دفعة وتعتمدها، تحليل نقاط الضعف ومقارنة المجموعات يظهروا هنا." />
        </section>
      </div>
    );
  }

  const { data: submissions } = await admin
    .from("submissions")
    .select("id, assessment_id, student_id, final_score")
    .in("assessment_id", assessmentIds)
    .in("status", ["approved", "sent_to_parent"]);

  const submissionList = submissions ?? [];
  const assessmentBySubmission = new Map(
    submissionList.map((s) => [s.id, s.assessment_id])
  );

  // متوسط الدرجات (كنسبة مئوية) لكل واجب/امتحان.
  const scoresByAssessment = new Map<string, number[]>();
  for (const submission of submissionList) {
    if (typeof submission.final_score !== "number") continue;
    const list = scoresByAssessment.get(submission.assessment_id) ?? [];
    list.push(submission.final_score);
    scoresByAssessment.set(submission.assessment_id, list);
  }

  const averages: AssessmentAveragePoint[] = [...assessmentList]
    .reverse()
    .map((assessment) => {
      const scores = scoresByAssessment.get(assessment.id) ?? [];
      const avg =
        scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
      return {
        id: assessment.id,
        title: assessment.title,
        average_percent: avg === null ? null : percent(avg, assessment.total_marks),
        submissions: scores.length,
      };
    });

  // الأسئلة والدروس الضعيفة للواجب المختار (الأحدث افتراضيًا).
  const selected =
    assessmentList.find((a) => a.id === requestedId) ?? assessmentList[0]!;

  const selectedSubmissionIds = submissionList
    .filter((s) => s.assessment_id === selected.id)
    .map((s) => s.id);

  let weakQuestions: WeakQuestion[] = [];
  let weakTopics: WeakTopic[] = [];
  // مين غلط فعلًا في كل درس (submission_id -> دروس غلط فيها) عشان تنبيه
  // الضعف يروح لأولياء الطلاب اللي غلطوا في الدرس ده بس، مش لكل اللي سلّموا.
  const wrongTopicsBySubmission = new Map<string, Set<string>>();

  if (selectedSubmissionIds.length > 0) {
    const { data: grades } = await admin
      .from("question_grades")
      .select("submission_id, question_number, topic_tag, max_mark, awarded_mark")
      .in("submission_id", selectedSubmissionIds);

    const questionMap = new Map<number, QuestionAggregate>();
    const topicMap = new Map<string, { total: number; wrong: number }>();

    for (const grade of grades ?? []) {
      if (!assessmentBySubmission.has(grade.submission_id)) continue;

      // "أخطأ" = لم ينل الدرجة الكاملة للسؤال.
      const wrong = grade.awarded_mark < grade.max_mark;
      if (wrong && grade.topic_tag) {
        const set = wrongTopicsBySubmission.get(grade.submission_id) ?? new Set<string>();
        set.add(grade.topic_tag);
        wrongTopicsBySubmission.set(grade.submission_id, set);
      }

      const existing = questionMap.get(grade.question_number) ?? {
        assessmentId: selected.id,
        questionNumber: grade.question_number,
        topic: grade.topic_tag,
        total: 0,
        wrong: 0,
      };
      existing.total += 1;
      if (wrong) existing.wrong += 1;
      if (!existing.topic && grade.topic_tag) existing.topic = grade.topic_tag;
      questionMap.set(grade.question_number, existing);

      if (grade.topic_tag) {
        const topic = topicMap.get(grade.topic_tag) ?? { total: 0, wrong: 0 };
        topic.total += 1;
        if (wrong) topic.wrong += 1;
        topicMap.set(grade.topic_tag, topic);
      }
    }

    weakQuestions = Array.from(questionMap.values())
      .map((q) => ({
        question_number: q.questionNumber,
        topic: q.topic,
        total: q.total,
        wrong: q.wrong,
        wrong_percent: percent(q.wrong, q.total),
      }))
      .filter(
        (q) =>
          q.total >= MIN_ANSWERS_FOR_WEAKNESS &&
          q.wrong_percent > WEAKNESS_THRESHOLD_PERCENT
      )
      .sort((a, b) => b.wrong_percent - a.wrong_percent);

    weakTopics = Array.from(topicMap.entries())
      .map(([topic, value]) => ({
        topic,
        total: value.total,
        wrong_percent: percent(value.wrong, value.total),
      }))
      .filter(
        (t) =>
          t.total >= MIN_ANSWERS_FOR_WEAKNESS &&
          t.wrong_percent > WEAKNESS_THRESHOLD_PERCENT
      )
      .sort((a, b) => b.wrong_percent - a.wrong_percent);
  }

  // مقارنة المجموعات: متوسط الدرجات المعتمدة وحضور الشهر الحالي لكل مجموعة،
  // من بيانات المدرس الحقيقية بس. مجموعة من غير بيانات بتظهر «لسه مفيش بيانات».
  const month = currentMonthKey();
  const [groupsResult, groupStudentsResult, monthAttendanceResult] = await Promise.all([
    admin.from("groups").select("id, name, grade_level").eq("teacher_id", auth.teacherId).order("name"),
    admin.from("students").select("id, group_id").eq("teacher_id", auth.teacherId).eq("is_active", true),
    admin
      .from("attendance")
      .select("student_id, status")
      .eq("teacher_id", auth.teacherId)
      .gte("session_date", `${month}-01`),
  ]);
  const assessmentTotal = new Map(assessmentList.map((a) => [a.id, a.total_marks]));
  const groupComparison = (groupsResult.data ?? []).map((group) => {
    const memberIds = new Set(
      (groupStudentsResult.data ?? []).filter((row) => row.group_id === group.id).map((row) => row.id as string)
    );
    const percents = submissionList
      .filter((sub) => memberIds.has(sub.student_id) && typeof sub.final_score === "number")
      .map((sub) => percent(sub.final_score as number, assessmentTotal.get(sub.assessment_id) ?? 0))
      .filter((value) => Number.isFinite(value));
    const attendanceRows = (monthAttendanceResult.data ?? []).filter((row) =>
      memberIds.has(row.student_id as string)
    );
    const attended = attendanceRows.filter((row) => row.status !== "absent").length;
    return {
      id: group.id as string,
      name: group.name as string,
      gradeLevel: group.grade_level as string,
      students: memberIds.size,
      averagePercent:
        percents.length > 0
          ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length)
          : null,
      gradedPapers: percents.length,
      attendancePercent:
        attendanceRows.length > 0 ? Math.round((attended / attendanceRows.length) * 100) : null,
      sessions: attendanceRows.length,
    };
  });

  // تنبيه الضعف: أولياء أمور طلاب التقييم المختار، وأضعف درس من التحليل الحقيقي.
  const weakestTopic = weakTopics[0]?.topic ?? null;
  const selectedStudentIds = Array.from(
    new Set(
      submissionList
        .filter(
          (sub) =>
            sub.assessment_id === selected.id &&
            weakestTopic !== null &&
            wrongTopicsBySubmission.get(sub.id)?.has(weakestTopic)
        )
        .map((sub) => sub.student_id)
    )
  );
  const { data: waSettings } = await admin
    .from("teacher_whatsapp_settings")
    .select("whatsapp_number, message_templates")
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{ whatsapp_number: string | null; message_templates: Record<string, string> | null }>();
  // أرقام أولياء الأمور للي عنده students.manage بس: الـgrader بيحلل
  // النتائج (analytics.view) من غير ما توصله أرقام تواصل.
  const canSeeParentPhones = hasPermission(auth.role, "students.manage");
  const { data: weaknessStudents } =
    canSeeParentPhones && weakestTopic && selectedStudentIds.length > 0
      ? await admin
          .from("students")
          .select("id, name, parent_phone")
          .eq("teacher_id", auth.teacherId)
          .in("id", selectedStudentIds)
          .order("name")
      : { data: [] as { id: string; name: string; parent_phone: string | null }[] };

  return (
    <div className="space-y-5">
      <PageHeader
        icon="target"
        title="تحليل نقاط الضعف"
        subtitle={`أضعف الفصول عند طلابك بناءً على نتائج التقييمات — التحليل بيحسب الأوراق المعتمدة بس، والسؤال ضعيف لو أكتر من ${formatPercentValue(WEAKNESS_THRESHOLD_PERCENT)} غلطوا فيه.`}
        actions={
          <Link href="/dashboard/bank-paper" className="nz-btn nz-violet nz-sm">
            <DemoIcon name="bolt" size={15} aria-hidden="true" /> اعمل تقييم علاجي
          </Link>
        }
      />

      <AnalyticsCharts
        averages={averages}
        assessments={assessmentList.map((a) => ({ id: a.id, title: a.title }))}
        selectedId={selected.id}
        selectedTitle={selected.title}
        approvedCount={selectedSubmissionIds.length}
        weakQuestions={weakQuestions}
        weakTopics={weakTopics}
      />

      {canSeeParentPhones && weakestTopic ? (
        <WhatsAppQueueSender
          teacherWhatsappNumber={waSettings?.whatsapp_number ?? null}
          title={`ابعت تنبيه الضعف في «${weakestTopic}» لأولياء الأمور`}
          emptyText="مفيش أولياء أمور تبعتلهم تنبيه الضعف دلوقتي."
          items={(weaknessStudents ?? []).map((student) => ({
            id: student.id,
            studentName: student.name,
            parentPhone: student.parent_phone,
            message: renderTemplate(
              waSettings?.message_templates?.weakness,
              { student: student.name, topic: weakestTopic },
              `أهلًا بحضرتك، ${student.name} محتاج يركز على «${weakestTopic}» الفترة الجاية بعد «${selected.title}». هنشتغل عليها في الحصص الجاية، ومتابعتكم في البيت هتفرق.`
            ),
          }))}
        />
      ) : null}

      <SectionCard
        title="مقارنة المجموعات"
        subtitle={`متوسط الدرجات من الأوراق المعتمدة في آخر ${toArabicDigits(ASSESSMENTS_LIMIT)} واجب/امتحان، والحضور لشهر ${formatMonthLabel(month)}.`}
        icon="users"
        tone="blue"
        ariaLabel="مقارنة المجموعات"
      >
        {groupComparison.length === 0 ? (
          <EmptyState icon="users" tone="blue" title="لسه مفيش مجموعات" body="اعمل مجموعة من قسم المجموعات والمقارنة تظهر هنا." />
        ) : (
          <div className="nz-tbl-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">المجموعة</th>
                  <th scope="col">طلاب نشطون</th>
                  <th scope="col">متوسط الدرجات</th>
                  <th scope="col">أوراق معتمدة</th>
                  <th scope="col">حضور الشهر</th>
                </tr>
              </thead>
              <tbody>
                {groupComparison.map((group) => (
                  <tr key={group.id}>
                    <td className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                      {group.name}
                      <span className="block text-xs font-normal text-[light-dark(#5d6d8c,#a9b8d2)]">{group.gradeLevel}</span>
                    </td>
                    <td>{toArabicDigits(group.students)}</td>
                    <td>
                      {group.averagePercent === null ? (
                        "لسه مفيش بيانات"
                      ) : (
                        <span className="block min-w-28">
                          <span className="font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{formatPercentValue(group.averagePercent)}</span>
                          <ProgressBar value={group.averagePercent} tone="blue" label={`متوسط درجات ${group.name}`} className="mt-1.5 h-1.5" />
                        </span>
                      )}
                    </td>
                    <td>{toArabicDigits(group.gradedPapers)}</td>
                    <td>
                      {group.attendancePercent === null ? (
                        "لسه مفيش حصص"
                      ) : (
                        <span className="block min-w-28">
                          <span className="font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{formatPercentValue(group.attendancePercent)}</span>
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]"> ({toArabicDigits(group.sessions)} تسجيل)</span>
                          <ProgressBar value={group.attendancePercent} tone="teal" label={`حضور ${group.name}`} className="mt-1.5 h-1.5" />
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
    }
