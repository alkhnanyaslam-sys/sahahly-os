import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { signupOptions } from "@/lib/signup-options";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    track_id: z.string().uuid().optional(),
    grade_id: z.string().uuid().optional(),
  })
  .refine((value) => value.track_id || value.grade_id, {
    message: "اختار الصف أو الشعبة.",
  });

/**
 * حفظ صف/شعبة الطالب — أول مرة، واستكمال ملف ناقص، وتغيير لاحق.
 *
 * الصف والشعبة بيحددوا المواد اللي الطالب بيشوفها (التخصيص الموحد)،
 * فالحفظ بيتحقق من وجودهما واتساقهما قبل الربط بالحساب. تغيير
 * الشعبة أو الصف بيحدّث المحتوى المعروض فورًا، وسجل الاختبارات
 * والأخطاء والتقدم ما بيتمسش — دي جداول user_id مستقلة.
 * صف له شعب بلا شعبة مختارة ما بيتحفظش كملف مكتمل.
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
    return Response.json({ error: "اختار الصف أو الشعبة من القايمة." }, { status: 422 });
  }

  const options = await signupOptions();
  const track = parsed.data.track_id
    ? options.tracks.find((item) => item.id === parsed.data.track_id) ?? null
    : null;
  if (parsed.data.track_id && !track) {
    return Response.json(
      { error: "الشعبة دي مش موجودة. حدّث الصفحة واختار تاني." },
      { status: 404 }
    );
  }
  const gradeId = track?.grade_id ?? parsed.data.grade_id ?? null;
  const grade = gradeId
    ? options.grades.find((item) => item.id === gradeId) ?? null
    : null;
  if (!grade) {
    return Response.json(
      { error: "الصف ده مش موجود. حدّث الصفحة واختار تاني." },
      { status: 404 }
    );
  }
  if (parsed.data.grade_id && track && track.grade_id !== parsed.data.grade_id) {
    return Response.json(
      { error: "الشعبة دي مش من شعب الصف المختار." },
      { status: 422 }
    );
  }
  const gradeHasTracks =
    grade.has_tracks || options.tracks.some((item) => item.grade_id === grade.id);
  if (gradeHasTracks && !track) {
    return Response.json(
      { error: "الصف ده له شعب، اختار شعبتك عشان موادك تظهر لك." },
      { status: 422 }
    );
  }

  const admin = createAdminClient();
  const { data: updatedRows, error } = await admin
    .from("student_profiles")
    .update({ track_id: track?.id ?? null, grade_id: grade.id })
    .eq("user_id", student.userId)
    .select("user_id");

  if (!error && (!updatedRows || updatedRows.length === 0)) {
    return Response.json(
      { error: "مفيش ملف طالب مربوط بحسابك، فاختيارك ما اتحفظش. كلّم مدرسك." },
      { status: 404 }
    );
  }
  if (error) {
    return Response.json({ error: "مقدرناش نحفظ اختيارك. جرّب تاني." }, { status: 500 });
  }

  return Response.json({
    ok: true,
    track_id: track?.id ?? null,
    track_name: track?.name ?? null,
    grade_id: grade.id,
    grade_name: grade.name,
  });
}
