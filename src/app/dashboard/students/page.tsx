import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { hasPermission, requirePermission } from "@/lib/auth";
import { currentMonthKey } from "@/lib/utils";
import StudentsManager, {
  type ManagerGroup,
  type ManagerStudent,
} from "@/components/dashboard/StudentsManager";
import PageHeader from "@/components/dashboard/PageHeader";
import { XPanel } from "@/components/dashboard/TeacherDemo";
import { toArabicDigits } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STUDENTS_LIMIT = 2000;

export default async function StudentsPage() {
  const auth = await requirePermission("students.manage");
  const admin = createAdminClient();
  const teacherId = auth.teacherId;
  const month = currentMonthKey();

  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

  const [groupsResult, studentsResult, paymentsResult, attendanceResult] = await Promise.all([
    admin
      .from("groups")
      .select("id, name, grade_level, schedule_info, weekday, starts_at")
      .eq("teacher_id", teacherId)
      .order("name", { ascending: true }),
    admin
      .from("students")
      .select(
        "id, name, student_code, group_id, student_phone, parent_phone, is_active"
      )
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

  return (
    <div className="space-y-5">
      <XPanel title={<><DemoIcon name="users" size={19} aria-hidden="true" /> إضافة الطلاب بسرعة — 3 طرق في مكان واحد</>}>
        <p className="nz-card-sub" style={{ margin: ".4rem 0 .7rem" }}>
          طالب واحد، أو استيراد قائمة، أو رابط انضمام يبعته الطلاب بنفسهم.
        </p>
        <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap" }}>
          <a href="#student-search" className="nz-btn nz-violet nz-sm">
            <DemoIcon name="plus" size={15} aria-hidden="true" /> إضافة طالب واحد
          </a>
          <a href="#student-search" className="nz-ghost-btn">
            <DemoIcon name="upload" size={15} aria-hidden="true" /> استيراد قائمة
          </a>
          <Link href="/dashboard/groups" className="nz-ghost-btn">
            <DemoIcon name="link" size={15} aria-hidden="true" /> رابط انضمام مجموعة
          </Link>
        </div>
      </XPanel>

      <PageHeader
        icon="users"
        title="الطلاب"
        subtitle={`${toArabicDigits(students.length)} طالب في كل المجموعات — أضف يدويًا أو استورد Excel/CSV وتابع الحضور والاشتراك.`}
      />


      <StudentsManager
        groups={groups}
        students={students}
        month={month}
        canManagePayments={hasPermission(auth.role, "payments.manage")}
        focus="students"
      />
    </div>
  );
    }
