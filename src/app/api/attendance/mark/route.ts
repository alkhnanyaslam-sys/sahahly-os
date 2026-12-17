import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { todayKey } from "@/lib/utils";

export const runtime = "nodejs";

const schema = z.object({
  student_id: uuidSchema,
  status: z.enum(["absent", "present"]),
});

/** تسجيل غياب (أو رجوع عنه) لطالب في جلسة النهاردة، من غير مسح كود. */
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

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_id, status } = parsed.data;
  const admin = createAdminClient();

  const { data: student } = await admin
    .from("students")
    .select("id")
    .eq("id", student_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{ id: string }>();

  if (!student) {
    return Response.json({ error: "مفيش طالب بالبيانات دي." }, { status: 404 });
  }

  const sessionDate = todayKey();
  const { data: existing } = await admin
    .from("attendance")
    .select("id")
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student_id)
    .eq("session_date", sessionDate)
    .limit(1)
    .maybeSingle<{ id: string }>();

  if (existing) {
    const { error } = await admin
      .from("attendance")
      .update({ status, scanned_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("teacher_id", auth.teacherId);
    if (error) return Response.json({ error: "مقدرناش نحدّث الحضور. جرّب تاني." }, { status: 500 });
    return Response.json({ ok: true, updated: true, status }, { status: 200 });
  }

  const { error } = await admin.from("attendance").insert({
    teacher_id: auth.teacherId,
    student_id,
    session_date: sessionDate,
    status,
    scanned_at: new Date().toISOString(),
  });

  if (error) {
    return Response.json({ error: "مقدرناش نسجّل الغياب. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, updated: false, status }, { status: 201 });
}
