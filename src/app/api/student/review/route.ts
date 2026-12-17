import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

const DUE_LIMIT = 5;
/** تباعد المراجعة: يوم عن كل إجابة صحيحة، بحد أقصى ٣٠ يومًا. */
const MAX_SPACING_DAYS = 30;

const answerSchema = z.object({
  question_id: z.string().uuid(),
  chosen_index: z.number().int().min(0).max(3),
});

/** الأسئلة المستحقة الآن: التي أخطأ فيها الطالب ولم تُعَد له بعد. */
export async function GET() {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "تعذر التحقق من الهوية." }, { status: 500 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_mistakes")
    .select("id, subject, topic, question, options")
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString())
    .order("last_seen_at", { ascending: true })
    .limit(DUE_LIMIT);

  if (error) {
    return Response.json({ error: "تعذر تحميل أسئلة المراجعة." }, { status: 500 });
  }

  const { count } = await admin
    .from("student_mistakes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString());

  return Response.json({ ok: true, due: count ?? 0, questions: data ?? [] });
}

/** إجابة على سؤال مراجعة: تُصحّح على السيرفر، ثم يُحدَّد موعدها القادم. */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "تعذر التحقق من الهوية." }, { status: 500 });
  }

  if (!(await allowRequest("student-review", student.userId, 60, 40))) {
    return Response.json({ error: "إجابات كثيرة في وقت قصير. خذ نفسًا وحاول بعد دقيقة." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }

  const parsed = answerSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "البيانات غير صالحة." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("student_mistakes")
    .select("id, correct_index, explanation, times_right, times_wrong")
    .eq("id", parsed.data.question_id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (error) {
    return Response.json({ error: "تعذر التحقق من السؤال." }, { status: 500 });
  }
  if (!row) {
    return Response.json({ error: "السؤال غير موجود." }, { status: 404 });
  }

  const correct = parsed.data.chosen_index === row.correct_index;
  const spacingDays = correct
    ? Math.min(MAX_SPACING_DAYS, Math.max(1, (row.times_right ?? 0) + 1))
    : 0;
  const nextSeen = new Date(Date.now() + spacingDays * 24 * 60 * 60 * 1000);

  await admin
    .from("student_mistakes")
    .update(
      correct
        ? { times_right: (row.times_right ?? 0) + 1, last_seen_at: nextSeen.toISOString() }
        : {
            times_wrong: (row.times_wrong ?? 0) + 1,
            times_right: 0,
            last_seen_at: new Date().toISOString(),
          }
    )
    .eq("id", row.id)
    .eq("user_id", student.userId);

  return Response.json({
    ok: true,
    correct,
    correct_index: row.correct_index,
    explanation: row.explanation,
    next_due_at: nextSeen.toISOString(),
  });
}
