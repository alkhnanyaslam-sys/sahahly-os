import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { contentLanguageOf } from "@/lib/question-language-core";
import {
  resolveLockedTeacherSubject,
  subjectLockError,
} from "@/lib/teacher-subject-lock";
import { GRADE_LABELS, parseTeacherBankScope } from "@/lib/teacher-bank-core";

export const runtime = "nodejs";
export const maxDuration = 30;

const rowSchema = z.object({
  question: z.string().trim().min(10).max(2000),
  answer: z.string().trim().min(1).max(2000),
  marks: z.number().min(0.5).max(50),
  format: z.enum(["short_answer", "mcq", "essay", "fill_blank", "true_false"]).default("short_answer"),
  options: z.array(z.string().trim().min(1)).max(6).optional(),
  correct_index: z.number().int().min(0).max(5).nullable().optional(),
  lesson_key: z.string().trim().max(120).nullable().optional(),
  topic: z.string().trim().max(120).nullable().optional(),
  level: z.string().trim().min(2).max(80),
  // تقييم صعوبة السؤال بمعايير quiz-mix-core؛ غيابه = غير مقيّم بصدق.
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).nullable().optional(),
  stage: z.string().trim().max(80).nullable().optional(),
  has_figure: z.boolean().optional(),
});

const bodySchema = z.object({
  // المادة اختيارية في الطلب: بتتقرا من حساب المدرس، وطلب مادة
  // تانية بيرجع 403 (قفل مادة المدرس).
  subject: z.string().trim().max(100).optional(),
  grade: z.number().int().min(1).max(3).nullable().optional(),
  system: z.enum(["general", "baccalaureate"]).nullable().optional(),
  track: z.string().trim().max(80).nullable().optional(),
  /** يُقبل للتوافق مع العملاء القدامى ويُتجاهل: المدرس لا يمنح نفسه «official». */
  answer_status: z.enum(["official", "derived"]).optional(),
  source_url: z.string().trim().max(500).nullable().optional(),
  source_page: z.number().int().min(1).nullable().optional(),
  rows: z.array(rowSchema).min(1).max(200),
});

/**
 * إدخال أسئلة البنك من المدرس نفسه — في مادته المقفولة بس.
 *
 * ده المسار الصادق الوحيد لتعبئة البنك دلوقتي: الأسئلة اللي بنحاول نستخرجها
 * آليًا من أوراق الوزارة بتطلع مشوّهة (شوف تجربة الـOCR)، وسؤال مشوّه في
 * البنك أسوأ من بنك فاضي لأنه بيتطبع. المدرس بيكتب السؤال وإجابته ودرجته،
 * وبيتدخل بحالة إجابة موثوقة، والمكرر بيتشال بالهاش.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const input = parsed.data;
  const admin = createAdminClient();
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const lockError = subjectLockError(lockedSubject, input.subject);
  if (lockError) return lockError;
  const subject = lockedSubject as string;
  const scope = parseTeacherBankScope({
    grade: input.grade,
    system: input.system,
    track: input.track,
  });
  if (!scope) {
    return Response.json({ error: "الصف أو النظام أو الشعبة مش مظبوطين." }, { status: 400 });
  }
  // سؤال اختيارات ناقص (اختيارات أقل من ٤ أو مفتاح بره الاختيارات أو شكل
  // معلن من غير ملف) ما يدخلش البنك على إنه جاهز: بيترفض برسالة واضحة
  // بدل ما يتخزن ويتحجب بصمت عن كل سطح.
  for (const [index, row] of input.rows.entries()) {
    if (row.has_figure) {
      return Response.json(
        { error: `السؤال رقم ${index + 1} معلن إنه محتاج شكل، ومفيش رفع شكل هنا. شيل علامة الشكل أو ابعته من مسار الصور.` },
        { status: 422 }
      );
    }
    if (row.format === "mcq" || row.format === "true_false") {
      const options = row.options ?? [];
      const minOptions = row.format === "mcq" ? 4 : 2;
      if (options.length < minOptions) {
        return Response.json(
          { error: `السؤال رقم ${index + 1} اختياراته ناقصة: محتاج ${minOptions} اختيارات على الأقل.` },
          { status: 422 }
        );
      }
      if (typeof row.correct_index !== "number" || row.correct_index < 0 || row.correct_index >= options.length) {
        return Response.json(
          { error: `السؤال رقم ${index + 1} مفيهوش اختيار صحيح محدد من اختياراته.` },
          { status: 422 }
        );
      }
      if (!options.some((option) => option.trim() === row.answer.trim())) {
        return Response.json(
          { error: `السؤال رقم ${index + 1}: نص الإجابة مش مطابق لأي اختيار، فالتصحيح هيبقى على اختيار غلط.` },
          { status: 422 }
        );
      }
    }
  }
  const rows = input.rows.map((row) => ({
    // السؤال بيتحفظ بمادة المدرس المقفولة ونطاقه ولغة مادته، مهما
    // العميل بعت — فمفيش سؤال بيتلخبط في مادة أو صف أو لغة تانية.
    subject,
    grade: scope.grade,
    system: scope.system,
    track: scope.track,
    language: contentLanguageOf(subject),
    topic: row.topic ?? null,
    level: GRADE_LABELS[scope.grade] ?? row.level,
    difficulty: row.difficulty ?? null,
    stage: "secondary",
    format: row.format,
    question: row.question,
    options: row.options ?? [],
    correct_index: row.correct_index ?? null,
    model_answer: row.answer,
    scoring_points: [],
    explanation: null,
    question_hash: createHash("sha256").update(row.question.trim()).digest("hex"),
    source: "teacher_entry",
    // منسوب للمدرس ومحجوز للمراجعة: لا يخدم طلاب غيره ولا مدرسين آخرين
    // قبل مراجعة المالك/الإدارة، لكن صاحبه يقدر يستخدمه في ورقته.
    source_book: null,
    hold_reason: `teacher_entry unreviewed: teacher:${auth.userId}`,
    updated_by: `teacher:${auth.userId}`,
    source_url: input.source_url ?? null,
    source_page: input.source_page ?? null,
    marks: row.marks,
    has_figure: row.has_figure === true,
    answer_status: "held",
    lesson_key: row.lesson_key ?? null,
  }));

  // eslint-disable-next-line
  const bank = admin.from("question_bank") as any;
  let { data, error } = await bank
    .upsert(rows, { onConflict: "question_hash", ignoreDuplicates: true })
    .select("id");
  if (error) {
    // أعمدة لسه ما اتطبقتش في بيئة ما: الحفظ من غيرها بدل الفشل.
    const legacyRows = rows.map(
      ({ difficulty: _difficulty, grade: _grade, system: _system, track: _track, language: _language, ...rest }) => rest
    );
    ({ data, error } = await bank
      .upsert(legacyRows, { onConflict: "question_hash", ignoreDuplicates: true })
      .select("id"));
  }

  if (error) {
    return Response.json({ error: "مقدرناش نحفظ الأسئلة دلوقتي. جرّب تاني." }, { status: 500 });
  }

  const inserted = (data ?? []).length;
  return Response.json(
    {
      ok: true,
      inserted,
      duplicates: rows.length - inserted,
      message:
        inserted === rows.length
          ? `اتحفظ ${inserted} سؤال باسمك وبانتظار المراجعة قبل النشر العام. تقدر تستخدمه في ورقتك.`
          : `اتحفظ ${inserted} سؤال باسمك وبانتظار المراجعة، و${rows.length - inserted} كانوا موجودين قبل كده.`,
    },
    { status: 200 }
  );
}

/**
 * سحب سؤال كتبه المدرس بنفسه ولسه بانتظار المراجعة.
 *
 * من غير المسار ده السؤال الغلط كان بيفضل محجوب باسم المدرس للأبد ومفيش
 * غير المالك يقدر يشيله. الحذف مقيد بثلاثة شروط معًا: الصف من إدخال مدرس
 * (teacher_entry)، وصاحبه هو الطالب الحذف نفسه (updated_by)، ولسه محجوب
 * (held) — أول ما يتنشر بعد المراجعة بيبقى تحت إدارة المنصة ومش بيتحذف من هنا.
 */
export async function DELETE(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }
  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return Response.json({ error: "السؤال مش مظبوط. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const lockError = subjectLockError(lockedSubject, null);
  if (lockError) return lockError;
  // eslint-disable-next-line
  const bank = admin.from("question_bank") as any;
  const { data, error } = await bank
    .delete()
    .eq("id", id)
    .eq("subject", lockedSubject)
    .eq("source", "teacher_entry")
    .eq("answer_status", "held")
    .eq("updated_by", `teacher:${auth.userId}`)
    .select("id");

  if (error) {
    return Response.json({ error: "مقدرناش نحذف السؤال دلوقتي. جرّب تاني." }, { status: 500 });
  }
  if (!data || data.length === 0) {
    return Response.json(
      { error: "السؤال ده مش موجود عندك بانتظار المراجعة، فمش هيتحذف من هنا." },
      { status: 404 }
    );
  }
  return Response.json({ ok: true, deleted: data.length });
}
