import DemoIcon from "@/components/dashboard/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { hasPermission, requirePermission } from "@/lib/auth";
import { currentMonthKey, formatMonthLabel } from "@/lib/utils";
import { monthKeySchema } from "@/lib/validation";
import StudentReports, {
  type StudentReportRow,
} from "@/components/dashboard/StudentReports";
import type { AttendanceStatus, SubmissionStatus } from "@/types/database";
import PageHeader from "@/components/dashboard/PageHeader";
import WhatsAppQueueSender from "@/components/dashboard/WhatsAppQueueSender";
import { TeacherWaStrip } from "@/components/dashboard/TeacherDemo";
import { toArabicDigits } from "@/lib/utils";
import { renderTemplate } from "@/lib/whatsapp-link";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";

const STUDENTS_LIMIT = 2000;
const SUBMISSIONS_LIMIT = 5000;
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const GRADED_BUCKET = "graded-pdfs";

const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "present",
  "absent",
  "late",
  "makeup_session",
];

function getMonthRange(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  return { start: start.toISOString(), end: end.toISOString() };
}

export default async function StudentReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("analytics.view");
  const subjectViolation = await teacherSubjectPageViolation(
    auth.teacherId,
    await searchParams
  );
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice title="التقارير" message={subjectViolation} backHref="/dashboard/reports" />
    );
  }
  // أكواد الطلاب (بيانات دخول) وهواتف الأولياء وروابط الأوراق الموقعة
  // وطابور واتساب: students.manage بس. analytics.view وحدها (grader)
  // تشوف الأرقام والحضور من غير أي بيانات اتصال أو أكواد أو ملفات.
  const canStudentData = hasPermission(auth.role, "students.manage");
  const { month: requestedMonth } = await searchParams;
  const currentMonth = currentMonthKey();
  const month = monthKeySchema.safeParse(requestedMonth).success
    ? requestedMonth!
    : currentMonth;
  const { start, end } = getMonthRange(month);
  const admin = createAdminClient();

  const studentsQuery = canStudentData
    ? admin.from("students").select("id, name, student_code, is_active, parent_phone, group_id")
    : admin.from("students").select("id, name, is_active, group_id");
  const [studentsResult, attendanceResult, assessmentsResult] = await Promise.all([
    studentsQuery
      .eq("teacher_id", auth.teacherId)
      .order("name", { ascending: true })
      .limit(STUDENTS_LIMIT),
    admin
      .from("attendance")
      .select("student_id, status, session_date")
      .eq("teacher_id", auth.teacherId)
      .gte("session_date", month + "-01")
      .lt("session_date", end.slice(0, 10))
      .limit(10000),
    admin
      .from("assessments")
      .select("id, title, total_marks")
      .eq("teacher_id", auth.teacherId),
  ]);

  const students = studentsResult.data ?? [];
  const assessmentList = assessmentsResult.data ?? [];
  const assessmentIds = assessmentList.map((assessment) => assessment.id);
  const assessmentById = new Map(assessmentList.map((assessment) => [assessment.id, assessment]));

  const { data: submissions } = assessmentIds.length
    ? await admin
        .from("submissions")
        .select("id, student_id, assessment_id, graded_pdf_url, submitted_at, status")
        .in("assessment_id", assessmentIds)
        .gte("submitted_at", start)
        .lt("submitted_at", end)
        .neq("status", "pending_ai")
        .order("submitted_at", { ascending: false })
        .limit(SUBMISSIONS_LIMIT)
    : { data: null };

  const { data: electronicAttempts } = assessmentIds.length
    ? await (admin as any).from("assessment_attempts")
        .select("id, roster_student_id, assessment_id, score, max_score, status, submitted_at, approved_at")
        .in("assessment_id", assessmentIds)
        .in("status", ["submitted", "approved"])
        .gte("submitted_at", start)
        .lt("submitted_at", end)
        .order("submitted_at", { ascending: false })
        .limit(10000)
    : { data: null };
  const electronicByStudent = new Map<string, { approvedCount: number; pendingCount: number; sumPercent: number; latestTitle: string | null; latestScore: number | null; latestMax: number | null }>();
  for (const attempt of (electronicAttempts ?? []) as any[]) {
    if (!attempt.roster_student_id) continue;
    const entry = electronicByStudent.get(attempt.roster_student_id) ?? {
      approvedCount: 0, pendingCount: 0, sumPercent: 0, latestTitle: null, latestScore: null, latestMax: null,
    };
    if (attempt.status === "approved") {
      entry.approvedCount += 1;
      if (Number(attempt.max_score) > 0) entry.sumPercent += (Number(attempt.score) / Number(attempt.max_score)) * 100;
      if (!entry.latestTitle) {
        entry.latestTitle = assessmentById.get(attempt.assessment_id)?.title ?? "تقييم إلكتروني";
        entry.latestScore = Number(attempt.score);
        entry.latestMax = Number(attempt.max_score);
      }
    } else {
      entry.pendingCount += 1;
    }
    electronicByStudent.set(attempt.roster_student_id, entry);
  }

  const studentById = new Map(students.map((student) => [student.id, student]));
  const countsByStudent = new Map<
    string,
    Record<AttendanceStatus, number>
  >();

  for (const record of attendanceResult.data ?? []) {
    if (!studentById.has(record.student_id)) continue;
    const status = record.status as AttendanceStatus;
    if (!ATTENDANCE_STATUSES.includes(status)) continue;
    const counts = countsByStudent.get(record.student_id) ?? {
      present: 0,
      absent: 0,
      late: 0,
      makeup_session: 0,
    };
    counts[status] += 1;
    countsByStudent.set(record.student_id, counts);
  }

  const latestSubmissionByStudent = new Map<
    string,
    NonNullable<typeof submissions>[number]
  >();
  for (const submission of submissions ?? []) {
    if (!latestSubmissionByStudent.has(submission.student_id)) {
      latestSubmissionByStudent.set(submission.student_id, submission);
    }
  }

  const gradedPaths = !canStudentData ? [] : Array.from(
    new Set(
      Array.from(latestSubmissionByStudent.values())
        .map((submission) => submission.graded_pdf_url)
        .filter((path): path is string => Boolean(path))
    )
  );

  const { data: signedFiles } = gradedPaths.length
    ? await admin.storage
        .from(GRADED_BUCKET)
        .createSignedUrls(gradedPaths, SIGNED_URL_TTL_SECONDS)
    : { data: null };
  const signedUrlByPath = new Map(
    (signedFiles ?? [])
      .filter((file) => Boolean(file.signedUrl))
      .map((file) => [file.path, file.signedUrl as string])
  );

  const rows: StudentReportRow[] = students.map((student) => {
    const counts = countsByStudent.get(student.id) ?? {
      present: 0,
      absent: 0,
      late: 0,
      makeup_session: 0,
    };
    const submission = latestSubmissionByStudent.get(student.id);
    const assessment = submission
      ? assessmentById.get(submission.assessment_id)
      : null;
    const status = submission?.status as SubmissionStatus | undefined;

    return {
      studentId: student.id,
      name: student.name,
      studentCode: canStudentData ? ((student as { student_code?: string }).student_code ?? "") : "",
      isActive: student.is_active,
      parentPhone: canStudentData ? ((student as { parent_phone?: string | null }).parent_phone ?? null) : null,
      attendance: counts,
      totalSessions: counts.present + counts.absent + counts.late + counts.makeup_session,
      paper: submission
        ? {
            title: assessment?.title ?? "ورقة إجابة",
            submittedAt: submission.submitted_at,
            href:
              (submission.graded_pdf_url && signedUrlByPath.get(submission.graded_pdf_url)) ||
              (status === "approved" || status === "sent_to_parent"
                ? `/dashboard/grading/${submission.id}`
                : null),
          }
        : null,
      electronic: (() => {
        const e = electronicByStudent.get(student.id);
        return e ? {
          approvedCount: e.approvedCount,
          pendingCount: e.pendingCount,
          averagePercent: e.approvedCount ? Math.round(e.sumPercent / e.approvedCount) : null,
          latestTitle: e.latestTitle,
          latestScore: e.latestScore,
          latestMax: e.latestMax,
        } : { approvedCount: 0, pendingCount: 0, averagePercent: null, latestTitle: null, latestScore: null, latestMax: null };
      })(),
    };
  });

  const [groupsResult, waResult, scoreRowsResult] = await Promise.all([
    admin.from("groups").select("id, name").eq("teacher_id", auth.teacherId).order("name"),
    admin.from("teacher_whatsapp_settings").select("whatsapp_number, message_templates").eq("teacher_id", auth.teacherId).maybeSingle<{ whatsapp_number: string | null; message_templates: Record<string, string> | null }>(),
    assessmentIds.length
      ? admin.from("submissions").select("assessment_id, final_score, submitted_at").in("assessment_id", assessmentIds).not("final_score", "is", null).gte("submitted_at", new Date(Date.now() - 180 * 86_400_000).toISOString()).limit(5000)
      : Promise.resolve({ data: null }),
  ]);
  const totalMarksById = new Map(assessmentList.map((a) => [a.id, a.total_marks as number]));
  const monthAvg = new Map<string, { sum: number; n: number; label: string }>();
  for (const row of scoreRowsResult.data ?? []) {
    const total = totalMarksById.get(row.assessment_id as string);
    if (!total || typeof row.final_score !== "number") continue;
    const d = new Date(row.submitted_at as string);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const entry = monthAvg.get(key) ?? { sum: 0, n: 0, label: new Intl.DateTimeFormat("ar-EG", { month: "long", timeZone: "Africa/Cairo" }).format(d) };
    entry.sum += (row.final_score / total) * 100;
    entry.n += 1;
    monthAvg.set(key, entry);
  }
  if (assessmentIds.length) {
    const { data: approvedAttempts } = await (admin as any).from("assessment_attempts")
      .select("score, max_score, submitted_at, approved_at")
      .in("assessment_id", assessmentIds).eq("status", "approved")
      .gte("submitted_at", new Date(Date.now() - 180 * 86_400_000).toISOString()).limit(10000);
    for (const row of (approvedAttempts ?? []) as any[]) {
      if (!Number(row.max_score)) continue;
      const d = new Date(row.approved_at ?? row.submitted_at);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const entry = monthAvg.get(key) ?? { sum: 0, n: 0, label: new Intl.DateTimeFormat("ar-EG", { month: "long", timeZone: "Africa/Cairo" }).format(d) };
      entry.sum += (Number(row.score) / Number(row.max_score)) * 100;
      entry.n += 1;
      monthAvg.set(key, entry);
    }
  }
  const chartVals = [...monthAvg.entries()].sort().slice(-6).map(([, v]) => ({ label: v.label, value: Math.round(v.sum / v.n) }));
  const bestStudents = rows
    .filter((r) => r.totalSessions > 0)
    .map((r) => ({ ...r, rate: Math.round(((r.attendance.present + r.attendance.late + r.attendance.makeup_session) / r.totalSessions) * 100) }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 4);
  const groupRows = (groupsResult.data ?? []).map((g) => {
    const members = students.filter((st) => st.group_id === g.id);
    const memberRows = rows.filter((r) => members.some((m) => m.id === r.studentId));
    const sessions = memberRows.reduce((a, r) => a + r.totalSessions, 0);
    const attended = memberRows.reduce((a, r) => a + r.attendance.present + r.attendance.late + r.attendance.makeup_session, 0);
    return { id: g.id as string, name: g.name as string, count: members.length, rate: sessions ? Math.round((attended / sessions) * 100) : null };
  });

  const totalPresent = rows.reduce(
    (sum, row) => sum + row.attendance.present + row.attendance.late + row.attendance.makeup_session,
    0
  );
  const totalAbsent = rows.reduce((sum, row) => sum + row.attendance.absent, 0);
  const paperCount = rows.filter((row) => row.paper).length;

  return (
    <div className="space-y-5">
      <TeacherWaStrip number={waResult.data?.whatsapp_number ?? null} />
      <PageHeader
        icon="bars"
        title="التقارير"
        subtitle="حضور كل طالب ونتائجه الإلكترونية المعتمدة ومتوسطها — الاعتماد من التقييمات بيضيف النتيجة هنا تلقائيًا."
        actions={
          <a href="#reports-table" className="nz-btn nz-violet nz-sm">
            <DemoIcon name="download" size={15} /> تصدير CSV
          </a>
        }
      />

      <div className="nz-g-main">
        <section className="nz-tcard">
          <h3>متوسط درجات الطلاب شهريًا</h3>
          <p className="nz-card-sub">من 100 — كل المجموعات</p>
          {chartVals.length ? (
            <div className="nz-bars-chart">
              {chartVals.map((v, i) => (
                <div key={v.label + i} className={`col${i === chartVals.length - 1 ? " hot" : ""}`}>
                  <b>{toArabicDigits(v.value)}</b>
                  <i style={{ height: `${v.value * 1.35}px` }} />
                  <span>{v.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="nz-card-sub" style={{ marginTop: ".8rem" }}>لسه مفيش درجات معتمدة — أول ما تعتمد نتيجة إلكترونية أو ورقة، متوسط كل شهر يظهر هنا.</p>
          )}
        </section>
        <section className="nz-tcard">
          <h3>أفضل الطلاب</h3>
          <div className="nz-rows">
            {bestStudents.length ? (
              bestStudents.map((st, i) => (
                <div key={st.studentId} className="nz-row-item">
                  <span className="ric" style={{ background: "var(--nz-amber-soft)", fontWeight: 800 }}>{toArabicDigits(i + 1)}</span>
                  <div>
                    <b>{st.name}</b>
                    <span className="sub">نسبة حضور {formatMonthLabel(month)}</span>
                  </div>
                  <span className="end"><b>{toArabicDigits(st.rate)}٪</b></span>
                </div>
              ))
            ) : (
              <p className="nz-card-sub" style={{ marginTop: ".5rem" }}>لسه مفيش حضور مسجل الشهر ده.</p>
            )}
          </div>
          <a href="#parent-reports" className="nz-btn nz-teal nz-sm nz-block" style={{ marginTop: ".8rem" }}>
            <DemoIcon name="mail" size={15} /> ابعت تقارير أولياء الأمور
          </a>
        </section>
      </div>

      {groupRows.length ? (
        <div className="nz-tbl-wrap">
          <table>
            <thead>
              <tr><th>المجموعة</th><th>الطلاب</th><th>متوسط الحضور</th><th>تقدم المنهج</th></tr>
            </thead>
            <tbody>
              {groupRows.map((g, i) => (
                <tr key={g.id}>
                  <td><b>{g.name}</b></td>
                  <td>{toArabicDigits(g.count)}</td>
                  <td>{g.rate === null ? "—" : `${toArabicDigits(g.rate)}٪`}</td>
                  <td style={{ minWidth: 150 }}>
                    <span className="nz-bar"><i style={{ width: `${g.rate ?? 0}%`, background: ["#1457e6", "#0bb39a", "#7b5cff", "#f59e0b"][i % 4] }} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {canStudentData ? (
      <section className="nz-tcard" id="parent-reports">
        <h3 style={{ display: "flex", alignItems: "center", gap: ".45rem" }}>
          <DemoIcon name="mail" size={19} /> تقارير واتساب لأولياء الأمور
        </h3>
        <p className="nz-card-sub">
          معاينة الرسالة قبل الإرسال، والإرسال من واتسابك انت واحدًا تلو الآخر — مفيش إرسال تلقائي.
        </p>
      </section>
      ) : null}

      <div id="reports-table" />

      <StudentReports
        month={month}
        monthLabel={formatMonthLabel(month)}
        rows={rows}
        totals={{
          students: rows.length,
          present: totalPresent,
          absent: totalAbsent,
          papers: paperCount,
        }}
        currentMonthLabel={formatMonthLabel(month)}
      />

      {canStudentData ? (
      <WhatsAppQueueSender
        teacherWhatsappNumber={waResult.data?.whatsapp_number ?? null}
        title="ابعت التقرير الشهري لأولياء الأمور على واتساب"
        emptyText="مفيش طلاب نشطين تبعتلهم تقرير الشهر ده."
        items={rows
          .filter((row) => row.isActive)
          .map((row) => {
            const attended =
              row.attendance.present + row.attendance.late + row.attendance.makeup_session;
            return {
              id: row.studentId,
              studentName: row.name,
              parentPhone: row.parentPhone,
              message: renderTemplate(
                waResult.data?.message_templates?.report,
                {
                  student: row.name,
                  month: formatMonthLabel(month),
                  present: attended,
                  absent: row.attendance.absent,
                },
                row.totalSessions > 0
                  ? `تقرير ${row.name} لشهر ${formatMonthLabel(month)} على نظملي: حضر ${attended} من ${row.totalSessions} حصة، وغاب ${row.attendance.absent}.` +
                    (row.electronic?.averagePercent !== null && row.electronic?.averagePercent !== undefined ? ` متوسط نتائجه الإلكترونية المعتمدة ${row.electronic.averagePercent}٪` + (row.electronic.latestTitle ? `، وآخرها «${row.electronic.latestTitle}» ${row.electronic.latestScore}/${row.electronic.latestMax}.` : ".") : "") +
                    (row.paper ? ` آخر ورقة سلّمها: ${row.paper.title}.` : "")
                  : `تقرير ${row.name} لشهر ${formatMonthLabel(month)} على نظملي: لسه مفيش حصص مسجلة الشهر ده.`
              ),
            };
          })}
      />
      ) : null}
    </div>
  );
}
