import DemoIcon from "@/components/dashboard/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { formatDateAr, toArabicDigits, todayKey } from "@/lib/utils";
import AttendanceScanner, {
  type AttendanceGroupOption,
} from "@/components/dashboard/AttendanceScanner";
import AttendanceDemo, {
  type AttHistoryRow,
  type AttStudent,
} from "@/components/dashboard/AttendanceDemo";
import PageHeader from "@/components/dashboard/PageHeader";
import { TeacherWaStrip } from "@/components/dashboard/TeacherDemo";
import TodayAbsences, {
  type AbsenceRow,
  type PickableStudent,
} from "@/components/dashboard/TodayAbsences";

export const dynamic = "force-dynamic";
export const metadata = { title: "الحضور" };

/**
 * الحضور بجسم الديمو حرفيًا: شريط واتساب، رأس بزري «مسح QR/حفظ الحضور»،
 * شرائح مجموعة وتاريخ، عدّادات، قائمة حاضر/غائب، سجل الحضور.
 * الماسح الحقيقي وغياب النهاردة (واتساب ولي الأمر) أسفل الجسم.
 */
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
  const groupNameById = new Map(options.map((g) => [g.id, g.name]));

  const today = todayKey();
  const weekAgo = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);

  const [todayResult, absencesResult, activeStudentsResult, historyResult, waResult] =
    await Promise.all([
      admin
        .from("attendance")
        .select("student_id, status")
        .eq("teacher_id", auth.teacherId)
        .eq("session_date", today),
      admin
        .from("attendance")
        .select("id, student_id, students ( name, student_code, parent_phone )")
        .eq("teacher_id", auth.teacherId)
        .eq("session_date", today)
        .eq("status", "absent")
        .order("scanned_at", { ascending: true }),
      admin
        .from("students")
        .select("id, name, student_code, group_id")
        .eq("teacher_id", auth.teacherId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .limit(2000),
      admin
        .from("attendance")
        .select("session_date, status")
        .eq("teacher_id", auth.teacherId)
        .gte("session_date", weekAgo)
        .order("session_date", { ascending: false }),
      admin
        .from("teacher_whatsapp_settings")
        .select("whatsapp_number, message_templates")
        .eq("teacher_id", auth.teacherId)
        .maybeSingle<{ whatsapp_number: string | null; message_templates: Record<string, string> | null }>(),
    ]);

  const todayCount = (todayResult.data ?? []).length;
  const statusByStudent = new Map(
    (todayResult.data ?? []).map((row) => [
      row.student_id as string,
      row.status === "absent" ? ("absent" as const) : ("present" as const),
    ])
  );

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

  const attStudents: AttStudent[] = (activeStudentsResult.data ?? []).map((student) => ({
    id: student.id as string,
    name: student.name as string,
    groupId: (student.group_id as string | null) ?? null,
    groupName: student.group_id
      ? groupNameById.get(student.group_id as string) ?? "مجموعة"
      : "من غير مجموعة",
    status: statusByStudent.get(student.id as string) ?? null,
  }));

  const historyByDate = new Map<string, AttHistoryRow>();
  for (const row of historyResult.data ?? []) {
    const key = String(row.session_date).slice(0, 10);
    const entry =
      historyByDate.get(key) ??
      ({
        dateLabel: formatDateAr(new Date(`${key}T12:00:00`)),
        present: 0,
        absent: 0,
        total: 0,
      } satisfies AttHistoryRow);
    entry.total += 1;
    if (row.status === "absent") entry.absent += 1;
    else entry.present += 1;
    historyByDate.set(key, entry);
  }
  const history = [...historyByDate.values()];

  return (
    <div>
      <TeacherWaStrip number={waResult.data?.whatsapp_number ?? null} />
      <PageHeader
        icon="check"
        title="الحضور"
        subtitle={`${options[0] ? `مجموعة ${options[0].name} — ` : ""}النهاردة ${formatDateAr(new Date())} • المعروض ${toArabicDigits(attStudents.length)} طالب نشط.`}
        actions={
          <>
            <a href="#attendance-scanner" className="nz-btn nz-violet nz-sm">
              <DemoIcon name="qr" size={16} /> مسح QR
            </a>
            <a href="#attendance-scanner" className="nz-btn nz-teal nz-sm">
              حفظ الحضور
            </a>
          </>
        }
      />

      <AttendanceDemo
        groups={options.map((g) => ({ id: g.id, name: g.name }))}
        students={attStudents}
        history={history}
        todayLabel={formatDateAr(new Date())}
      />

      <div id="attendance-scanner" className="space-y-5" style={{ marginTop: "1.5rem" }}>
        <AttendanceScanner groups={options} initialTodayCount={todayCount} />
        <TodayAbsences
          dateLabel={formatDateAr(new Date())}
          rows={absences}
          students={pickable}
          absenceTemplate={waResult.data?.message_templates?.absence ?? null}
          teacherWhatsappNumber={waResult.data?.whatsapp_number ?? null}
        />
      </div>
    </div>
  );
}
