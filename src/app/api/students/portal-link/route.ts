import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";

export const runtime = "nodejs";

const linkSchema = z.object({
  student_id: uuidSchema,
  portal_user_id: uuidSchema.nullable(),
});

/**
 * ربط حساب البوابة بطالب في الكشف (أو فك الربط).
 * الربط يمتد للطلبات المفتوحة، فالطالب يشوفها فورًا.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("students.manage");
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

  const parsed = linkSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_id, portal_user_id } = parsed.data;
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

  if (portal_user_id) {
    const { data: profile } = await admin
      .from("student_profiles")
      .select("user_id")
      .eq("user_id", portal_user_id)
      .maybeSingle<{ user_id: string }>();
    if (!profile) {
      return Response.json({ error: "حساب البوابة ده مش موجود." }, { status: 404 });
    }
  }

  const { error } = await admin
    .from("students")
    .update({ portal_user_id })
    .eq("id", student_id)
    .eq("teacher_id", auth.teacherId);

  if (error) {
    return Response.json({ error: "مقدرناش نحفظ الربط. جرّب تاني." }, { status: 500 });
  }

  // الطلبات المفتوحة تتبع الربط الجديد، والمفكوكة تتفرغ.
  const { error: paymentsError } = await admin
    .from("payments")
    .update({ portal_user_id })
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student_id)
    .is("settled_at", null);

  if (paymentsError) {
    return Response.json({ error: "الربط تم، بس مقدرناش نحدّث الطلبات المفتوحة. حدّث الصفحة." }, { status: 500 });
  }

  return Response.json({ ok: true, student_id, portal_user_id }, { status: 200 });
}
