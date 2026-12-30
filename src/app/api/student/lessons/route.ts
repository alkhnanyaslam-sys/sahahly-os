import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { firstZodError } from "@/lib/validation";
import {
  assertSubjectAllowed,
  isKnownSubject,
  subjectGuardResponse,
} from "@/lib/student-personalization";

export const runtime = "nodejs";

const lessonSchema = z.object({
  subject: z.string().trim().min(2, "اكتب اسم المادة.").max(60),
  teacher_name: z.string().trim().max(60).optional(),
  place: z.string().trim().max(80).optional(),
  weekday: z.coerce.number().int().min(0).max(6),
  starts_at: z.string().regex(/^\d{2}:\d{2}$/, "اكتب الوقت زي 16:30."),
  duration_minutes: z.coerce.number().int().min(15).max(300).default(60),
});

const deleteSchema = z.object({ id: z.string().uuid("الدرس مش موجود.") });

/** جدول دروس الطالب: كل صف بيتكتب لصاحب الجلسة بس، من غير أي وسيط. */
async function studentRows(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("students").select("id, teacher_id")
    .eq("portal_user_id", userId).eq("is_active", true).limit(100);
  return (data ?? []) as { id: string; teacher_id: string }[];
}

export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = lessonSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  // مادة منهج معروفة بره مسار الطالب مرفوضة (علمي علوم ما يجدولش
  // رياضيات منهج)، والعنوان الحر غير المنهجي (كورس خارجي) مسموح لأنه
  // جدول دروس الطالب الشخصي مش محتوى منصة.
  if (await isKnownSubject(parsed.data.subject)) {
    const guard = await assertSubjectAllowed(student.userId, parsed.data.subject);
    if (!guard.allowed) return subjectGuardResponse(guard);
  }

  const rows = await studentRows(student.userId);
  const row = rows[0];
  if (!row) return Response.json({ error: "مفيش صف طالب مربوط بحسابك. كلّم مدرسك." }, { status: 404 });

  const admin = createAdminClient();
  // eslint-disable-next-line
  const lessons = admin.from("student_lessons") as any;
  const { error } = await lessons.insert({
    student_id: row.id,
    teacher_id: row.teacher_id,
    subject: parsed.data.subject,
    teacher_name: parsed.data.teacher_name || null,
    place: parsed.data.place || null,
    weekday: parsed.data.weekday,
    starts_at: parsed.data.starts_at,
    duration_minutes: parsed.data.duration_minutes,
  });

  if (error) return Response.json({ error: "مقدرناش نحفظ الدرس. جرّب تاني." }, { status: 500 });
  return Response.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const rows = await studentRows(student.userId);
  if (!rows.length) return Response.json({ error: "مفيش صف طالب مربوط بحسابك." }, { status: 404 });

  const admin = createAdminClient();
  // eslint-disable-next-line
  const lessons = admin.from("student_lessons") as any;
  const { error } = await lessons.delete().eq("id", parsed.data.id).in("student_id", rows.map((row) => row.id));
  if (error) return Response.json({ error: "مقدرناش نحذف الدرس. جرّب تاني." }, { status: 500 });
  return Response.json({ ok: true });
}
