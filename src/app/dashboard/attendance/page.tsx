import { QrCode } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { todayKey } from "@/lib/utils";
import AttendanceScanner, {
  type AttendanceGroupOption,
} from "@/components/dashboard/AttendanceScanner";
import PageHeader from "@/components/dashboard/PageHeader";
import TodayAbsences, {
  type AbsenceRow,
  type PickableStudent,
} from "@/components/dashboard/TodayAbsences";
import { formatDateAr } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const auth = await requirePermission("attendance.scan");
  const admin = createAdminClient();

  const { data: groups } = await admin
    .from("groups")
    .select("id, name, grade_level")
    .eq("teacher_id", auth.teacherId)
    .order("name", { ascending: true });

  const options: AttendanceGroupOption[] = (groups ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    grade_level: group.grade_level,
  }));

  const today = todayKey();

  const { count: todayCount } = await admin
    .from("attendance")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", auth.teacherId)
    .eq("session_date", today);

  const [absencesResult, activeStudentsResult] = await Promise.all([
    admin
      .from("attendance")
      .select("id, student_id, students ( name, student_code, parent_phone )")
      .eq("teacher_id", auth.teacherId)
      .eq("session_date", today)
      .eq("status", "absent")
      .order("scanned_at", { ascending: true }),
    admin
      .from("students")
      .select("id, name, student_code")
      .eq("teacher_id", auth.teacherId)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(2000),
  ]);

  const absenceRows = (absencesResult.data ?? []) as unknown as {
    id: string;
    students: { name: string; student_code: string; parent_phone: string | null } | null;
  }[];

  const absences: AbsenceRow[] = absenceRows.flatMap((row) => {
    const student = row.students;
    if (!student) return [];
    return [
      {
        attendanceId: row.id,
        studentName: student.name,
        studentCode: student.student_code,
        parentPhone: student.parent_phone,
      },
    ];
  });

  const pickable: PickableStudent[] = (activeStudentsResult.data ?? []).map((student) => ({
    id: student.id as string,
    name: student.name as string,
    studentCode: student.student_code as string,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon={QrCode}
        tone="teal"
        title="الحضور والغياب"
        subtitle="امسح كود الطالب بالكاميرا أو بقارئ الباركود، أو اكتبه يدويًا."
      />

      <AttendanceScanner groups={options} initialTodayCount={todayCount ?? 0} />

      <TodayAbsences
        dateLabel={formatDateAr(new Date())}
        rows={absences}
        students={pickable}
      />
    </div>
  );
}
