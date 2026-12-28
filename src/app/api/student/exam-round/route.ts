import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { drawQuestions } from "@/lib/question-bank";
import { firstZodError } from "@/lib/validation";
import { assertSubjectAllowed, subjectGuardResponse } from "@/lib/student-personalization";
import { canReadBooks } from "@/lib/books-gate";
import { figurePathsOf, signFigurePaths } from "@/lib/quiz-figures";

export const runtime = "nodejs";

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(100),
  count: z.number().int().min(3).max(15).optional(),
  /** مستوى الصعوبة اللي الطالب اختاره؛ غيابه = متوسط. */
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).default("medium"),
  /** اختياري: جولة من ورقة سنة معينة أو لمرحلة معينة. */
  stage: z.string().trim().min(2).max(60).optional(),
  year: z.number().int().min(1990).max(2100).optional(),
});

/**
 * بداية جولة أسئلة امتحان.
 *
 * الأسئلة بتتسحب من بنك الأسئلة الجاهزة، مش بتتولد دلوقتي. لو المادة لسه مفيهاش
 * أسئلة في البنك، بنقولها صريحة بدل ما نولّد جولة ضعيفة.
 */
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

  // التخصيص الموحد: جولة في مادة بره مسار الطالب مرفوضة مهما اتبعت.
  const guard = await assertSubjectAllowed(student.userId, parsed.data.subject);
  if (!guard.allowed) return subjectGuardResponse(guard);

  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }

  const admin = createAdminClient();

  // حد الجولات في اليوم: بيتفرض هنا، والرسالة بتقول الباقة والعدد ومتى يتجدد.
  if (plan.limits.examRoundsPerDay !== null) {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count } = await admin
      .from("exam_rounds")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .gte("created_at", dayStart.toISOString());

    if ((count ?? 0) >= plan.limits.examRoundsPerDay) {
      return Response.json(
        {
          error: `وصلت لحد ${plan.label}: ${plan.limits.examRoundsPerDay} جولات أسئلة في اليوم، وعملت ${count} خلاص. الحد بيتجدد بعد نص الليل UTC، أو رقّي باقتك من صفحة الاشتراك.`,
        },
        { status: 429 }
      );
    }
  }

  const { questions, mix } = await drawQuestions(admin, {
    subject: parsed.data.subject,
    level: parsed.data.difficulty,
    stage: parsed.data.stage,
    year: parsed.data.year,
    count: parsed.data.count ?? 8,
    studyLanguage: student.studyLanguage,
    gradeScope: guard.personalization.gradeScope,
    bookGateOpen: canReadBooks(student.email),
  });
  if (questions.length < 3) {
    return Response.json(
      {
        error: `البنك لسه مفيهوش أسئلة كفاية لمادة «${parsed.data.subject}». اعمل كويز من مذكراتك الأول، والأسئلة اللي بتتولد بتتحفظ في البنك وتفتح الجولات.`,
      },
      { status: 422 }
    );
  }

  // أشكال الأسئلة بتتوقّع وقت بدء الجولة وبتتبعت مع السؤال: سؤال
  // صورة من غير صورته مش سؤال. المسار اللي مش في المخزن بيتحذف من
  // العرض بدل رابط مكسور.
  const signedFigures = await signFigurePaths(
    admin as never,
    questions.flatMap((q) => figurePathsOf(q.figures))
  );
  const publicQuestions = questions.map((q, index) => ({
    id: index + 1,
    format: q.format,
    question: q.question,
    options: q.options,
    figures: figurePathsOf(q.figures)
      .map((path) => signedFigures.get(path))
      .filter((url): url is string => Boolean(url))
      .map((url) => ({ url })),
  }));

  // eslint-disable-next-line
  const rounds = admin.from("exam_rounds") as any;
  const { data: round, error } = await rounds
    .insert({
      user_id: student.userId,
      subject: parsed.data.subject,
      questions: questions as unknown as never,
      total: questions.length,
      status: "in_progress",
    })
    .select("id")
    .single();

  const roundId = (round as { id?: string } | null)?.id;
  if (error || !roundId) {
    return Response.json({ error: "مقدرناش نبدأ الجولة. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, round_id: roundId, subject: parsed.data.subject, questions: publicQuestions, mix });
}
