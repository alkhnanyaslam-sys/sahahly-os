import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import {
  ATTENDANCE_QR_WINDOW_SECONDS,
  attendanceQrConfigured,
  attendanceQrWindowEndsAt,
  issueAttendanceQrToken,
} from "@/lib/attendance-qr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * كود حضور الطالب المتجدد: التوكن بيتصدر لصفوف الطالب المرتبطة
 * بحسابه هو بس (students.portal_user_id = جلسة الطالب)، ومفيش أي
 * وسيط من العميل يحدد طالب تاني. التوكن يعيش 15 ثانية (+ نافذة
 * سماح)، فالرد ممنوع يتخزن في أي كاش.
 */
export async function GET() {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json(
      { error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." },
      { status: 500 }
    );
  }

  if (!attendanceQrConfigured()) {
    return Response.json(
      { error: "كود الحضور المتجدد مش متاح دلوقتي. استخدم بطاقة الحضور المطبوعة." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createAdminClient();
  const { data: rows, error } = await admin
    .from("students")
    .select("id, teacher_id, name")
    .eq("portal_user_id", student.userId)
    .eq("is_active", true);

  if (error) {
    return Response.json(
      { error: "مقدرناش نجيب كود الحضور. جرّب تاني." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const now = Date.now();
  const linked = rows ?? [];

  // أسماء المدرسين للعرض بس لو الطالب مرتبط بأكتر من مدرس.
  const teacherNames = new Map<string, string>();
  if (linked.length > 1) {
    const { data: teachers } = await admin
      .from("teachers")
      .select("id, name")
      .in(
        "id",
        linked.map((row) => row.teacher_id as string)
      );
    for (const teacher of teachers ?? []) {
      teacherNames.set(teacher.id as string, (teacher.name as string) ?? "");
    }
  }

  return Response.json(
    {
      ok: true,
      linked: linked.length > 0,
      window_seconds: ATTENDANCE_QR_WINDOW_SECONDS,
      server_now: now,
      window_ends_at: attendanceQrWindowEndsAt(now),
      codes: linked.map((row) => ({
        student_id: row.id as string,
        teacher_name: teacherNames.get(row.teacher_id as string) ?? null,
        token: issueAttendanceQrToken(row.id as string, now),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
