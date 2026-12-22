import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";

export const runtime = "nodejs";

const bodySchema = z.object({ track_id: z.string().uuid() });

/**
 * حفظ مسار الطالب مرة واحدة.
 *
 * المسار بيحدد المواد اللي الطالب بيشوفها، فالحفظ هنا بيتحقق من إن المسار
 * موجود فعلًا قبل ما يتربط بالحساب — مسار مخترع كان هيسيب الطالب من غير مواد
 * ومش هيبان ليه السبب.
 */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    throw error;
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ error: "اختار مسار من القايمة." }, { status: 422 });
  }

  const admin = createAdminClient();
  const { data: track } = await admin
    .from("education_tracks")
    .select("id, name, grade_id")
    .eq("id", parsed.data.track_id)
    .maybeSingle<{ id: string; name: string; grade_id: string }>();

  if (!track) {
    return Response.json({ error: "المسار ده مش موجود. حدّث الصفحة واختار تاني." }, { status: 404 });
  }

  const { data: updatedRows, error } = await admin
    .from("student_profiles")
    .update({ track_id: track.id, grade_id: track.grade_id })
    .eq("user_id", student.userId)
    .select("user_id");

  if (!error && (!updatedRows || updatedRows.length === 0)) {
    return Response.json(
      { error: "مفيش ملف طالب مربوط بحسابك، فاختيار الشعبة ما اتحفظش. كلّم مدرسك." },
      { status: 404 }
    );
  }
  if (error) {
    return Response.json({ error: "مقدرناش نحفظ اختيارك. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, track_id: track.id, track_name: track.name });
}
