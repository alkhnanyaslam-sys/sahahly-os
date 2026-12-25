import Link from "next/link";
import { ArrowLeft, Link2, UserPlus, Users, UsersRound } from "lucide-react";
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

export const dynamic = "force-dynamic";
export const metadata = { title: "المجموعات" };

const STUDENTS_LIMIT = 2000;

/**
 * قسم المجموعات (الديمو): إدارة حقيقية للمجموعات بمواعيدها وبطاقات QR،
 * ورابط وQR وكود انضمام لكل مجموعة، وطلبات الانضمام المستنية قرار المدرس.
 */
export default async function GroupsPage() {
  const auth = await requirePermission("students.manage");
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
  const pendingJoin = joinResult.count ?? 0;

  return (
    <div className="space-y-5">
      <XPanel title={<><Link2 size={19} aria-hidden="true" /> ابعت مجموعتك للطلاب ينضموا ليها</>}>
        <p className="nz-card-sub" style={{ marginTop: ".4rem" }}>
          كل مجموعة تحت ليها زر نسخ رابط وQR وإرسال واتساب. الطالب يطلب الانضمام وانت توافق.
          رابط المجموعة غير كود البرومو (خصم 20٪ وعمولة 25٪).
        </p>
      </XPanel>

      <PageHeader
        icon={Users}
        tone="blue"
        title="المجموعات"
        subtitle="نظّم طلابك في مجموعات حسب الصف والمادة."
        actions={
          <>
          <a href="#group-name" className="nz-btn nz-violet nz-sm">+ مجموعة جديدة</a>
          <Link href="/dashboard/join-requests" className="btn-primary px-4">
            <UserPlus size={16} aria-hidden="true" />
            طلبات الانضمام
            {pendingJoin > 0 ? (
              <span className="inline-flex min-w-6 items-center justify-center rounded-pill bg-[var(--amber)] px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-[#0c1a36]">
                {toArabicDigits(pendingJoin)}
              </span>
            ) : null}
          </Link>
          </>
        }
      />


      <section aria-label="مؤشرات المجموعات" className="grid gap-3 sm:grid-cols-3">
        <KpiCard icon={UsersRound} tone="blue" label="المجموعات" value={toArabicDigits(groups.length)} caption="مجموعات شغالة على حسابك" />
        <KpiCard icon={Users} tone="teal" label="الطلاب النشطون" value={toArabicDigits(activeStudents)} caption="موزعين على مجموعاتك" />
        <KpiCard
          icon={UserPlus}
          tone="amber"
          label="طلبات انضمام مستنية"
          value={toArabicDigits(pendingJoin)}
          caption="من روابط انضمام المجموعات"
          state={pendingJoin > 0 ? "wait" : "ok"}
          stateLabel={pendingJoin > 0 ? "محتاجة قرارك" : "مفيش طلبات مستنية"}
        />
      </section>

      <StudentsManager
        groups={groups}
        students={students}
        month={month}
        canManagePayments={hasPermission(auth.role, "payments.manage")}
        focus="groups"
      />

      <GroupInviteLinks />

      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        الطالب اللي يبعت من رابط مجموعة بيظهر في طلبات الانضمام، وموافقتك بتعمله صف طالب بكود.
        <Link href="/dashboard/join-requests" className="link-quiet min-h-11">
          راجع الطلبات
          <ArrowLeft size={15} aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
