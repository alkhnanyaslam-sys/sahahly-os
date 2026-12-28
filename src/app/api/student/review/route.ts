import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveCorrectIndex } from "@/lib/answer-index";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { studentPlanFor, visibleMistakeIds } from "@/lib/student-plan";

export const runtime = "nodejs";

const DUE_LIMIT = 5;
/**
 * سلّم التباعد الثابت: يوم، 3، 7، 14، 30. الطالب يصعد درجة مع كل إجابة صحيحة،
 * وينزل درجة واحدة مع الخطأ، ويعود للدرجة الأولى فقط لو أخطأ مرتين متتاليتين.
 * times_right = الدرجة التي وصل إليها (0 إلى 5)، times_wrong = أخطاء متتالية.
 */
const SPACING_LADDER_DAYS = [1, 3, 7, 14, 30] as const;
const MAX_STEP = SPACING_LADDER_DAYS.length;

const answerSchema = z.union([
  z.object({
    question_id: z.string().uuid(),
    chosen_index: z.number().int().min(0).max(3),
  }),
  z.object({
    question_id: z.string().uuid(),
    // سؤال مكتوب: الطالب يعلّم النقاط اللي إجابته غطتها.
    hit_points: z.array(z.number().int().min(0).max(20)).max(20),
  }),
]);

/** الأسئلة المستحقة الآن: التي أخطأ فيها الطالب ولم تُعَد له بعد. */
export async function GET() {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  const admin = createAdminClient();
  // حد الباقة: المجانية جدولها نشط لآخر 10 أخطاء بس (وعد بطاقة
  // الأسعار)، والمدفوعة لكل الأخطاء. الفرض هنا في المسار نفسه.
  const plan = await studentPlanFor(student.userId);
  const visibleIds = await visibleMistakeIds(student.userId, plan);
  if (visibleIds !== null && visibleIds.length === 0) {
    return Response.json({ ok: true, due: 0, questions: [] });
  }
  let dueQuery = admin
    .from("student_mistakes")
    .select("id, subject, topic, question, options, format, model_answer, scoring_points, answer_status")
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString())
    .order("last_seen_at", { ascending: true })
    .limit(DUE_LIMIT);
  if (visibleIds !== null) dueQuery = dueQuery.in("id", visibleIds);
  const { data, error } = await dueQuery;

  if (error) {
    return Response.json({ error: "مقدرناش نحمّل أسئلة المراجعة. جرّب تاني." }, { status: 500 });
  }

  let countQuery = admin
    .from("student_mistakes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString());
  if (visibleIds !== null) countQuery = countQuery.in("id", visibleIds);
  const { count } = await countQuery;

  // سؤال مكتوب بلا نقاط تصحيح مالوش كارت مراجعة: الطالب بيكتب إجابة، يشوف
  // الإجابة، ومايلاقيش حاجة يقيّم بيها نفسه ولا طريقة يخلّص بيها الكارت.
  // (scoring_points فاضي في البنك كله دلوقتي، فده بيشيل الأسئلة المكتوبة من
  // قائمة المراجعة لحد ما النقاط تتكتب - وهو أحسن من كارت مسدود.)
  const questions = ((data ?? []) as Record<string, unknown>[]).filter(
    (row) =>
      (row.format ?? "mcq") === "mcq" ||
      (Array.isArray(row.scoring_points) && row.scoring_points.length > 0)
  ).map((row) =>
    // اختيار من متعدد: الإجابة النموذجية ما تخرجش قبل ما الطالب يجاوب
    // (POST بيرجّع الصح والشرح بعد الإجابة). المكتوب بيحتاج النموذج
    // للتقييم الذاتي، فبيفضل زي ما الواجهة مصمماها.
    (row.format ?? "mcq") === "mcq"
      ? { ...row, model_answer: null, scoring_points: null }
      : row
  );
  return Response.json({ ok: true, due: count ?? 0, questions });
}

/** إجابة على سؤال مراجعة: تُصحّح على السيرفر، ثم يُحدَّد موعدها القادم. */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (!(await allowRequest("student-review", student.userId, 60, 40))) {
    return Response.json({ error: "إجابات كثيرة في وقت قصير. خذ نفسًا وحاول بعد دقيقة." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = answerSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();
  // نفس حد آخر 10 أخطاء للمجانية: إجابة مباشرة بمعرف خطأ قديم بره
  // المجموعة المرئية بتترفض، مش بس بتختفي من القائمة.
  const plan = await studentPlanFor(student.userId);
  const visibleIds = await visibleMistakeIds(student.userId, plan);
  if (visibleIds !== null && !visibleIds.includes(parsed.data.question_id)) {
    return Response.json(
      { error: "الخطأ ده بره آخر 10 أخطاء في الباقة المجانية. رقّي باقتك عشان جدول المراجعة يشتغل على كل أخطائك." },
      { status: 403 }
    );
  }
  const { data: row, error } = await admin
    .from("student_mistakes")
    .select("id, format, correct_index, explanation, times_right, times_wrong, model_answer, scoring_points")
    .eq("id", parsed.data.question_id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (error) {
    return Response.json({ error: "مقدرناش نتأكد من السؤال. جرّب تاني." }, { status: 500 });
  }
  if (!row) {
    return Response.json({ error: "السؤال ده مش موجود." }, { status: 404 });
  }

  const isWritten = (row.format ?? "mcq") !== "mcq";
  const points = (row.scoring_points ?? []) as string[];
  const hitPoints = "hit_points" in parsed.data ? parsed.data.hit_points : [];
  const missedPoints = isWritten
    ? points.map((_, index) => index).filter((index) => !hitPoints.includes(index))
    : [];
  const resolved = isWritten
    ? null
    : resolveCorrectIndex({
        options: (row as { options?: unknown }).options ?? [],
        answerText: (row as { model_answer?: unknown }).model_answer ?? "",
        stored: row.correct_index,
        acceptedIndices: (row as { accepted_indices?: number[] | null }).accepted_indices ?? null,
      });
  const resolvedIndex = resolved ? resolved.index : null;
  const correct = isWritten
    ? points.length > 0 && missedPoints.length === 0
    : (() => {
        const chosen = "chosen_index" in parsed.data ? parsed.data.chosen_index : null;
        if (typeof chosen !== "number" || !resolved) return false;
        // المجموعة المقبولة، مش الرقم لوحده: الخيار التوأم بيتحسب صح.
        const accepted = resolved.accepted.length > 0 ? resolved.accepted : resolvedIndex === null ? [] : [resolvedIndex];
        return accepted.includes(chosen);
      })();
  const step = row.times_right ?? 0;
  const consecutiveWrong = row.times_wrong ?? 0;

  const nextStep = correct
    ? Math.min(MAX_STEP, step + 1)
    : consecutiveWrong > 0
      ? 0
      : Math.max(0, step - 1);
  const spacingDays = correct
    ? SPACING_LADDER_DAYS[Math.max(0, nextStep - 1)]
    : 0;
  const nextSeen = new Date(Date.now() + spacingDays * 24 * 60 * 60 * 1000);

  await admin
    .from("student_mistakes")
    .update({
      times_right: nextStep,
      times_wrong: correct ? 0 : consecutiveWrong + 1,
      last_seen_at: nextSeen.toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", student.userId);

  return Response.json({
    ok: true,
    correct,
    correct_index: resolvedIndex,
    explanation: row.explanation,
    model_answer: isWritten ? row.model_answer : undefined,
    scoring_points: isWritten ? points : undefined,
    missed_points: isWritten ? missedPoints : undefined,
    next_due_at: nextSeen.toISOString(),
  });
}
