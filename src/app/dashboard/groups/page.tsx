import Link from "next/link";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { hasPermission, requirePermission } from "@/lib/auth";
import { currentMonthKey, toArabicDigits } from "@/lib/utils";
import StudentsManager, {
  type ManagerGroup,
  type ManagerStudent,
} from "@/components/dashboard/StudentsManager";
import PageHeader from "@/components/dashboard/PageHeader";
import GroupInviteLinks from "@/components/dashboard/GroupInviteLinks";
import KpiCard from "@/components/dashboard/KpiCard";
import { XPanel } from "@/components/dashboard/TeacherDemo";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "المجموعات" };

const STUDENTS_LIMIT = 2000;

/**
 * قسم المجموعات (الديمو): إدارة حقيقية للمجموعات بمواعيدها وبطاقات QR،
 * ورابط وQR وكود انضمام لكل مجموعة، وطلبات الانضمام المستنية قرار المدرس.
 */
export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("students.manage");
  const subjectViolation = await teacherSubjectPageViolation(auth.teacherId, await searchParams);
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice title="المجموعات" message={subjectViolation} backHref="/dashboard/groups" />
    );
  }
  const admin = createAdminClient();
  const teacherId = auth.teacherId;
  const month = currentMonthKey();
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

  const [groupsResult, studentsResult, paymentsResult, attendanceResult, joinResult] =
    await Promise.all([
      admin
        .from("groups")
        .select("id, name, grade_level, schedule_info, weekday, starts_at")
        .eq("teacher_id", teacherId)
        .order("name", { ascending: true }),
      admin
        .from("students")
        .select("id, name, student_code, group_id, student_phone, parent_phone, is_active")
        .eq("teacher_id", teacherId)
        .order("name", { ascending: true })
        .limit(STUDENTS_LIMIT),
      admin
        .from("payments")
        .select("student_id, amount, status")
        .eq("teacher_id", teacherId)
        .eq("month", month),
      admin
        .from("attendance")
        .select("student_id, status")
        .eq("teacher_id", teacherId)
        .eq("session_date", todayKey),
      admin
        .from("enrollment_requests")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", teacherId)
        .eq("status", "pending"),
    ]);

  const attendanceToday = new Map(
    (attendanceResult.data ?? []).map((row) => [row.student_id, row.status as string])
  );
  const paymentByStudent = new Map(
    (paymentsResult.data ?? []).map((row) => [
      row.student_id,
      { status: row.status, amount: Number(row.amount) },
    ])
  );

  const groups: ManagerGroup[] = (groupsResult.data ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    grade_level: group.grade_level,
    schedule_info: group.schedule_info,
    weekday: typeof group.weekday === "number" ? group.weekday : null,
    starts_at: typeof group.starts_at === "string" ? group.starts_at : null,
  }));

  const students: ManagerStudent[] = (studentsResult.data ?? []).map((student) => {
    const payment = paymentByStudent.get(student.id);
    return {
      id: student.id,
      name: student.name,
      student_code: student.student_code,
      group_id: student.group_id,
      student_phone: student.student_phone,
      parent_phone: student.parent_phone,
      is_active: student.is_active,
      payment_status: payment?.status ?? "unpaid",
      payment_amount: payment?.amount ?? 0,
      attendance_today: attendanceToday.get(student.id) ?? null,
    };
  });

  const activeStudents = students.filter((student) => student.is_active).length;
  const groupPalette = [
    { color: "var(--nz-blue-d, #2563eb)", soft: "var(--nz-blue-soft)" },
    { color: "var(--nz-teal-d, #0aa88f)", soft: "var(--nz-teal-soft)" },
    { color: "var(--nz-green-d, #22a35c)", soft: "var(--nz-green-soft)" },
    { color: "var(--nz-violet-d, #7c6ce8)", soft: "var(--nz-violet-soft)" },
  ];
  const groupCards = groups.map((group, index) => {
    const members = students.filter((student) => student.group_id === group.id && student.is_active);
    const marked = members.filter((student) => student.attendance_today);
    const present = marked.filter((student) => student.attendance_today === "present").length;
    return {
      id: group.id,
      name: group.name,
      count: members.length,
      time: group.schedule_info ?? "",
      attPct: marked.length ? Math.round((present / marked.length) * 100) : null,
      ...groupPalette[index % groupPalette.length],
    };
  });
  const pendingJoin = joinResult.count ?? 0;

  return (
    <div className="space-y-5">
      <XPanel title={<><DemoIcon name="link" size={19} /> ابعت مجموعتك للطلاب ينضموا ليها</>}>
        <p className="nz-card-sub" style={{ marginTop: ".4rem" }}>
          كل مجموعة تحت ليها زر نسخ رابط وQR وإرسال واتساب. الطالب يطلب الانضمام وانت توافق.
          رابط المجموعة غير كود البرومو (سعر ثابت لطالبك وعمولة ثابتة ليك على أول دفعة).
        </p>
      </XPanel>

      <PageHeader
        icon="users"
        title="المجموعات"
        subtitle="نظّم طلابك في مجموعات حسب الصف والمادة."
        actions={
          <>
          <a href="#group-name" className="nz-btn nz-violet nz-sm">+ مجموعة جديدة</a>
          <Link href="/dashboard/join-requests" className="nz-btn nz-sm px-4">
            <DemoIcon name="userPlus" size={16} aria-hidden="true" />
            طلبات الانضمام
            {pendingJoin > 0 ? (
              <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-[var(--amber)] px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-[#0c1a36]">
                {toArabicDigits(pendingJoin)}
              </span>
            ) : null}
          </Link>
          </>
        }
      />


      <section aria-label="مؤشرات المجموعات" className="grid gap-3 sm:grid-cols-3">
        <KpiCard icon="layers" tone="blue" label="المجموعات" value={toArabicDigits(groups.length)} caption="مجموعات شغالة على حسابك" />
        <KpiCard icon="users" tone="teal" label="الطلاب النشطون" value={toArabicDigits(activeStudents)} caption="موزعين على مجموعاتك" />
        <KpiCard
          icon="mail"
          tone="amber"
          label="طلبات انضمام مستنية"
          value={toArabicDigits(pendingJoin)}
          caption="من روابط انضمام المجموعات"
          state={pendingJoin > 0 ? "wait" : "ok"}
          stateLabel={pendingJoin > 0 ? "محتاجة قرارك" : "مفيش طلبات مستنية"}
        />
      </section>

      <GroupInviteLinks cards={groupCards} />

      <StudentsManager
        groups={groups}
        students={students}
        month={month}
        canManagePayments={hasPermission(auth.role, "payments.manage")}
        focus="groups"
      />

      <p className="flex flex-wrap items-center gap-2 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
        الطالب اللي يبعت من رابط مجموعة بيظهر في طلبات الانضمام، وموافقتك بتعمله صف طالب بكود.
        <Link href="/dashboard/join-requests" className="nz-mini-btn min-h-11">
          راجع الطلبات
          <DemoIcon name="arrow" size={15} />
        </Link>
      </p>
    </div>
  );
}
