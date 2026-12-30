import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { parseCsvQuestions, parsePastedQuestions } from "@/lib/quiz-import";
import { guardTeacherSubjectRequest } from "@/lib/teacher-subject-lock-server";
import { resolveLockedTeacherSubject, subjectLockError } from "@/lib/teacher-subject-lock";
import { generateQuizQuestions } from "@/lib/gemini";
import { contentLanguageOf } from "@/lib/question-language-core";
import { buildExplanation } from "@/lib/explanation-core";
import { loadAssessmentReviewQuestions } from "@/lib/assessment-review";

export const runtime = "nodejs";

const structuredQuestion = z.object({
  prompt: z.string().trim().min(1).max(5000),
  options: z.array(z.string().trim().min(1).max(1000)).max(8).default([]),
  correct_index: z.number().int().min(0).max(7).nullable(),
  points: z.number().positive().max(1000).default(1),
  question_type: z.enum(["mcq", "essay"]).default("mcq"),
  model_answer: z.string().trim().max(5000).nullable().optional(),
  explanation: z.string().trim().max(5000).nullable().optional(),
  bank_question_id: z.string().uuid().nullable().optional(),
});
const bodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.enum(["preview", "save"]), format: z.enum(["paste", "csv"]), text: z.string().min(1).max(200_000) }),
  z.object({ mode: z.literal("save_structured"), questions: z.array(structuredQuestion).min(1).max(60) }),
  z.object({
    mode: z.literal("generate"),
    topic: z.string().trim().min(1).max(500),
    count: z.number().int().min(1).max(30),
    difficulty: z.enum(["easy", "medium", "hard", "expert"]).default("medium"),
    essay_count: z.number().int().min(0).max(10).default(0),
  }),
]);

async function authorize() {
  try {
    return { auth: await requireApiAuth("assessments.manage"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
    return { auth: null, response };
  }
}

async function ownedAssessment(assessmentId: string, teacherId: string) {
  const admin = createAdminClient();
  const { data } = await (admin as any)
    .from("assessments")
    .select("id, title, type, group_id, answer_mode, total_marks, duration_minutes, expected_question_count, published_at")
    .eq("id", assessmentId)
    .eq("teacher_id", teacherId)
    .maybeSingle();
  return data;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  // قفل المادة: أسئلة التقييم بلا مادة وصفية وبتتبع مدرسها، فالطلب
  // الصريح بمادة/لغة تانية بس هو اللي بيترفض 403.
  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    new URL(request.url).searchParams
  );
  if (subjectGuard) return subjectGuard;

  const { id } = await context.params;
  const assessment = await ownedAssessment(id, auth.teacherId);
  if (!assessment) {
    return Response.json({ error: "الواجب مش موجود." }, { status: 404 });
  }

  const admin = createAdminClient();
  // الشرح للمدرس دايمًا مضمون: المحفوظ على السؤال، وإلا شرح البنك
  // المرتبط، وإلا النموذج/البديل — نفس حكم مراجعة الطالب بعد الاعتماد.
  const loaded = await loadAssessmentReviewQuestions(admin, id);
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const questions = loaded.questions.map((question) => {
    const bank = question.bank_question_id
      ? loaded.bankById.get(question.bank_question_id)
      : undefined;
    const options = Array.isArray(question.options)
      ? question.options.filter((option): option is string => typeof option === "string")
      : [];
    return {
      ...question,
      options,
      explanation: buildExplanation({
        explanation: question.explanation?.trim() ? question.explanation : bank?.explanation,
        modelAnswer: question.model_answer,
        options,
        correctIndex: question.correct_index,
        topic: bank?.topic,
        subject: bank?.subject ?? lockedSubject,
        format: question.question_type === "essay" ? "essay" : "mcq",
      }).text,
    };
  });

  return Response.json({ ok: true, assessment, questions });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const { id } = await context.params;
  const assessment = await ownedAssessment(id, auth.teacherId);
  if (!assessment) {
    return Response.json({ error: "الواجب مش موجود." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "البيانات مش مظبوطة." },
      { status: 400 }
    );
  }

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  if (parsed.data.mode === "generate") {
    const admin = createAdminClient();
    const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
    const lockError = subjectLockError(lockedSubject, null);
    if (lockError) return lockError;
    try {
      const generated = await generateQuizQuestions({
        subject: lockedSubject as string,
        topic: parsed.data.topic,
        difficulty: parsed.data.difficulty,
        questionCount: parsed.data.count,
        languageName: contentLanguageOf(lockedSubject as string) === "en" ? "الإنجليزية" : "العربية",
        age: 17,
        formats: parsed.data.essay_count > 0 ? ["mcq", "essay"] : ["mcq"],
      });
      const questions = generated.questions.slice(0, parsed.data.count).map((q) => ({
        prompt: q.question,
        options: q.format === "mcq" ? q.options : [],
        correct_index: q.format === "mcq" ? q.correct_index : null,
        points: 1,
        question_type: q.format === "mcq" ? "mcq" as const : "essay" as const,
        model_answer: q.model_answer || null,
        explanation: q.explanation || null,
        bank_question_id: null,
      }));
      if (questions.length !== parsed.data.count) {
        return Response.json({ error: "التوليد رجّع عدد أقل من المطلوب. جرّب تاني." }, { status: 502 });
      }
      return Response.json({ ok: true, questions, errors: [] });
    } catch {
      return Response.json({ error: "مقدرناش نولّد الأسئلة دلوقتي. جرّب تاني أو اختار من البنك." }, { status: 502 });
    }
  }

  const result = parsed.data.mode === "save_structured"
    ? { questions: parsed.data.questions, errors: [] as string[] }
    : parsed.data.format === "csv"
      ? parseCsvQuestions(parsed.data.text)
      : parsePastedQuestions(parsed.data.text);

  if (parsed.data.mode === "preview") {
    return Response.json({ ok: true, questions: result.questions, errors: result.errors });
  }

  // الحفظ ممنوع لو فيه أي سطر مش مفهوم: المدرس لازم يشوف كل خطأ الأول.
  if (result.errors.length > 0) {
    return Response.json(
      { error: "فيه أسطر مش مفهومة، صلّحها الأول.", errors: result.errors },
      { status: 422 }
    );
  }
  if (result.questions.length === 0) {
    return Response.json({ error: "مفيش أسئلة في النص ده." }, { status: 422 });
  }
  if (assessment.expected_question_count && result.questions.length !== assessment.expected_question_count) {
    return Response.json({ error: `انت حددت ${assessment.expected_question_count} سؤال، واللي مكتوب ${result.questions.length}. كمّل العدد أو عدّل عدد الأسئلة في التقييم.` }, { status: 422 });
  }

  // حارس على رقم الإجابة: correct_index بره مدى اختياراته = سطر مش مفهوم،
  // والحفظ بيترفض. الفحص ده ممكن يفشل فعلًا - وده الفرق بينه وبين إعادة صياغة.
  // (21 ديسمبر، 03:55: الواجبات بتتكتب بيد المدرس ومعاها اختياراتها، فمفيش نص
  // إجابة يتقارن بيه؛ اللي ممكن يغلط هو رقم يشاور على اختيار مش موجود.)
  const outOfRange = result.questions
    .map((question, index) => ({ index, question }))
    .filter(({ question }) => {
      if (question.question_type === "essay") {
        return !(question.points > 0) || question.points > 1000;
      }
      const options = Array.isArray(question.options) ? question.options : [];
      const at = question.correct_index;
      return options.length < 2 || typeof at !== "number" || at < 0 || at >= options.length;
    });
  if (outOfRange.length > 0) {
    return Response.json(
      {
        error: "فيه أسئلة رقم إجابتها مش موجود في اختياراتها. صلّحها الأول.",
        errors: outOfRange.map(({ index, question }) => ({
          line: index + 1,
          message: `رقم الإجابة ${question.correct_index} والاختيارات ${Array.isArray(question.options) ? question.options.length : 0}`,
        })),
      },
      { status: 422 }
    );
  }

  const admin = createAdminClient();
  // استبدال الأسئلة بعد وجود محاولات بيعيد تفسير إجابات مسجلة على
  // أسئلة تانية. التصحيح بعد التسليم محتاج اختبار جديد.
  const { count: attemptCount } = await admin
    .from("assessment_attempts").select("id", { count: "exact", head: true }).eq("assessment_id", id);
  if ((attemptCount ?? 0) > 0) {
    return Response.json({ error: "فيه طلاب سلّموا الاختبار ده خلاص، فأسئلته ما تتغيرش. اعمل اختبار جديد لو محتاج تعديل." }, { status: 409 });
  }
  // سؤال جاي من البنك: الرابط والشرح بيتحققوا من الخادم، مش من
  // العميل — لازم يكون من مادة المدرس المقفولة وحالته قابلة للخدمة
  // (أو سؤاله هو المحجوز للمراجعة)، وشرح البنك هو اللي بيتحفظ
  // لقطةً على سؤال التقييم. رابط غريب/مادة تانية = رفض صريح.
  const bankIds = [
    ...new Set(
      result.questions
        .map((question) => ("bank_question_id" in question ? question.bank_question_id : null))
        .filter((value): value is string => typeof value === "string" && value.length > 0)
    ),
  ];
  const bankById = new Map<string, { explanation: string | null; model_answer: string | null }>();
  if (bankIds.length > 0) {
    const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
    const lockError = subjectLockError(lockedSubject, null);
    if (lockError) return lockError;
    const { data: bankRows, error: bankError } = await (admin as any)
      .from("question_bank")
      .select("id, subject, explanation, model_answer, answer_status, source, updated_by")
      .in("id", bankIds);
    if (bankError) {
      return Response.json({ error: "مقدرناش نتحقق من أسئلة البنك. جرّب تاني." }, { status: 500 });
    }
    for (const row of (bankRows ?? []) as any[]) {
      const ownHeld =
        row.answer_status === "held" &&
        row.source === "teacher_entry" &&
        row.updated_by === `teacher:${auth.userId}`;
      const servable = ["official", "derived", "published_third_party"].includes(row.answer_status);
      if (row.subject === lockedSubject && (servable || ownHeld)) {
        bankById.set(row.id, {
          explanation: row.explanation ?? null,
          model_answer: row.model_answer ?? null,
        });
      }
    }
    if (bankById.size !== bankIds.length) {
      return Response.json(
        { error: "فيه سؤال مش من بنك مادتك أو مش جاهز للخدمة. شيله واختار من بنك مادتك." },
        { status: 422 }
      );
    }
  }

  const rows = result.questions.map((question, index) => {
    const bankQuestionId =
      "bank_question_id" in question ? question.bank_question_id ?? null : null;
    const bank = bankQuestionId ? bankById.get(bankQuestionId) : undefined;
    return {
      assessment_id: id,
      position: index + 1,
      prompt: question.prompt,
      options: question.options,
      correct_index: question.correct_index,
      points: question.points,
      question_type: question.question_type,
      model_answer: question.model_answer ?? bank?.model_answer ?? null,
      explanation:
        ("explanation" in question && question.explanation?.trim()
          ? question.explanation
          : null) ??
        bank?.explanation ??
        null,
      bank_question_id: bankQuestionId,
    };
  });

  // بنكتب فوق نفس المواضع الأول، وبعدين بنمسح الزيادة.
  // كده لو الكتابة فشلت الأسئلة القديمة تفضل زي ما هي.
  let { error: upsertError } = await (admin as any)
    .from("assessment_questions")
    .upsert(rows, { onConflict: "assessment_id,position" });
  if (upsertError && /explanation/.test(upsertError.message ?? "")) {
    // هجرة 086 لسه ما اتطبقتش في بيئة ما: الشرح بيتحفظ في
    // model_answer لو فاضي بدل ما يضيع، والرابط بالبنك بيضل.
    const legacyRows = rows.map(({ explanation, ...row }) => ({
      ...row,
      model_answer: row.model_answer ?? explanation,
    }));
    ({ error: upsertError } = await (admin as any)
      .from("assessment_questions")
      .upsert(legacyRows, { onConflict: "assessment_id,position" }));
  }

  if (upsertError) {
    return Response.json({ error: "مقدرناش نحفظ الأسئلة. جرّب تاني." }, { status: 500 });
  }

  const { error: trimError } = await admin
    .from("assessment_questions")
    .delete()
    .eq("assessment_id", id)
    .gt("position", rows.length);

  if (trimError) {
    return Response.json({ error: "اتحفظت، بس مقدرناش نشيل الأسئلة القديمة الزيادة." }, { status: 500 });
  }

  // فيه أسئلة مقالية يبقى شكل الامتحان اختياري + مقالي، من غير ما
  // ننزّل امتحان تعليل قديم لاختياري بس من ورا المدرس.
  if (rows.some((row) => row.question_type === "essay")) {
    await admin.from("assessments").update({ answer_mode: "mcq_essay" }).eq("id", id);
  }
  // حفظ الأسئلة لا ينشر وحده. التقييم يفضل مسودة لحد ما المدرس
  // يضغط «انشر للطلاب» فيتحقق مسار النشر من العدد ويرسل الإشعار.
  return Response.json({
    ok: true,
    saved: rows.length,
    essay: rows.filter((row) => row.question_type === "essay").length,
    status: assessment.published_at ? "published" : "draft",
    published_at: assessment.published_at ?? null,
  });
}
