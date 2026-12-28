import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { attendanceScanSchema, firstZodError } from "@/lib/validation";
import {
  attendanceQrConfigured,
  isAttendanceQrToken,
  verifyAttendanceQrToken,
} from "@/lib/attendance-qr";
import { currentMonthKey, todayKey } from "@/lib/utils";
import type { AttendanceStatus } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * تسجيل حضور طالب عبر مسح كود الـ QR أو الإدخال اليدوي:
 * 1) التحقق من الصلاحية (attendance.scan) ومن أن الطالب يتبع نفس المدرس وأنه نشط.
 * 2) منع تكرار تسجيل الحضور لنفس الطالب في نفس اليوم والمجموعة.
 * 3) كشف الحصة التعويضية: إذا كان الطالب يحضر مع مجموعة غير مجموعته الأصلية
 *    (أو طُلب ذلك يدويًا) تُسجَّل الحالة makeup_session.
 * 4) فحص سداد اشتراك الشهر الحالي في payments (paid فقط يُعتبر مسدّدًا).
 * مفيش إرسال واتساب تلقائي هنا: الرسالة بتتبعت من المدرس بنفسه من زر واتساب،
 * والموقع مش بيبعت أي رسالة لوحده.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("attendance.scan");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = attendanceScanSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_code, group_id, session_date, is_makeup } = parsed.data;
  const admin = createAdminClient();

  // كود متجدد من موبايل الطالب (NZ1...) أو كود البطاقة المطبوعة الثابت.
  // بعد تحديد الطالب، باقي المنطق (مجموعة/تكرار/سداد) واحد للاتنين.
  let studentLookup = admin
    .from("students")
    .select("id, teacher_id, group_id, name, parent_phone, is_active")
    .eq("teacher_id", auth.teacherId);

  if (isAttendanceQrToken(student_code)) {
    if (!attendanceQrConfigured()) {
      return Response.json(
        { error: "كود الحضور المتجدد مش متاح دلوقتي. امسح بطاقة الحضور المطبوعة." },
        { status: 503 }
      );
    }
    const verified = verifyAttendanceQrToken(student_code);
    if (!verified.ok) {
      return Response.json(
        {
          error:
            verified.reason === "expired"
              ? "الكود ده انتهت صلاحيته. خلي الطالب يفتح كود الحضور على موبايله وامسحه وهو ظاهر."
              : "كود الحضور ده مش صح. خلي الطالب يعرض الكود من حسابه وامسحه تاني.",
        },
        { status: 401 }
      );
    }
    studentLookup = studentLookup.eq("id", verified.studentId);
  } else {
    studentLookup = studentLookup.eq("student_code", student_code);
  }

  const { data: student, error: studentError } = await studentLookup.maybeSingle();

  if (studentError) {
    return Response.json(
      { error: "مقدرناش ندور على الطالب. جرّب تاني." },
      { status: 500 }
    );
  }

  if (!student) {
    return Response.json({ error: "كود الطالب مش صح. راجعه واكتبه تاني." }, { status: 404 });
  }

  if (!student.is_active) {
    return Response.json(
      { error: "الطالب ده مش مفعّل. راجع المدرس." },
      { status: 403 }
    );
  }

  const sessionGroupId = group_id ?? student.group_id;

  if (group_id) {
    const { data: group } = await admin
      .from("groups")
      .select("id")
      .eq("id", group_id)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();

    if (!group) {
      return Response.json({ error: "المجموعة دي مش موجودة." }, { status: 404 });
    }
  }

  const sessionDate = session_date ?? todayKey();

  let duplicateQuery = admin
    .from("attendance")
    .select("id, status, scanned_at")
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student.id)
    .eq("session_date", sessionDate)
    .limit(1);

  duplicateQuery = sessionGroupId
    ? duplicateQuery.eq("group_id", sessionGroupId)
    : duplicateQuery.is("group_id", null);

  const { data: duplicate } = await duplicateQuery.maybeSingle();

  const month = currentMonthKey();
  const { data: payment } = await admin
    .from("payments")
    .select("status, amount")
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student.id)
    .eq("month", month)
    .maybeSingle();

  const paymentStatus = payment?.status ?? "unpaid";
  const isPaid = paymentStatus === "paid";

  if (duplicate) {
    return Response.json(
      {
        ok: true,
        already_recorded: true,
        student: { id: student.id, name: student.name },
        attendance_status: duplicate.status,
        payment: { month, status: paymentStatus, is_paid: isPaid },
      },
      { status: 200 }
    );
  }

  const isMakeup =
    Boolean(is_makeup) ||
    Boolean(
      group_id && student.group_id && group_id !== student.group_id
    );

  const attendanceStatus: AttendanceStatus = isMakeup ? "makeup_session" : "present";

  const { error: insertError } = await admin.from("attendance").insert({
    teacher_id: auth.teacherId,
    student_id: student.id,
    group_id: sessionGroupId,
    session_date: sessionDate,
    status: attendanceStatus,
  });

  if (insertError) {
    return Response.json(
      { error: "مقدرناش نسجّل الحضور. جرّب تاني." },
      { status: 500 }
    );
  }

  return Response.json(
    {
      ok: true,
      already_recorded: false,
      student: { id: student.id, name: student.name },
      attendance_status: attendanceStatus,
      is_makeup: isMakeup,
      payment: { month, status: paymentStatus, is_paid: isPaid },
    },
    { status: 201 }
  );
       }
