import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { weekStartOf } from "@/lib/review-week";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

const bodySchema = z.object({
  section_key: z.string().min(3).max(120),
  done: z.boolean(),
});

/** تعليم جزء من جدول المراجعة كتم. */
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
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const admin = createAdminClient();
  // eslint-disable-next-line
  const marks = admin.from("review_week_marks") as any;
  const weekStart = weekStartOf();

  if (parsed.data.done) {
    const { error } = await marks.upsert(
      { user_id: student.userId, week_start: weekStart, section_key: parsed.data.section_key },
      { onConflict: "user_id,week_start,section_key", ignoreDuplicates: true }
    );
    if (error) return Response.json({ error: "مقدرناش نحفظ التقدم." }, { status: 500 });
  } else {
    await marks
      .delete()
      .eq("user_id", student.userId)
      .eq("week_start", weekStart)
      .eq("section_key", parsed.data.section_key);
  }

  return Response.json({ ok: true, done: parsed.data.done });
}
