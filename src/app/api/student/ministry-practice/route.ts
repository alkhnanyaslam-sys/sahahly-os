import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import {
  MINISTRY_SOURCE_BOOK,
  PRINTABLE_ANSWER_STATUSES,
  questionLanguageFor,
  questionLanguageOrFilter,
  rowMatchesQuestionLanguage,
} from "@/lib/student-track";
import { assertSubjectAllowed, subjectGuardResponse } from "@/lib/student-personalization";
import {
  gradeScopeOrFilters,
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import { shuffle } from "@/lib/shuffle";
import { allowRequest } from "@/lib/rate-limit";
import { buildExplanation } from "@/lib/explanation-core";
import { recordStudentMistakes } from "@/lib/student-mistakes";

export const runtime = "nodejs";

/**
 * «تدريب على أسئلة الوزارة» — وضع الإجابة المكتوبة.
 *
 * أسئلة الوزارة المنقولة زي ما هي مالهاش مفتاح مطبوع. اللي اتفق عليه
 * اتنين موديلات من عيلتين مختلفتين دخل الجولة المصححة، واللي اختلفوا عليه
 * بييجي هنا: الطالب يكتب إجابته، وبعدها يشوف الإجابة المرجّحة، ومعاها
 * تنبيه إن فيه خلاف لو فيه. مفيش درجة، ومفيش حكم غلط/صح، ومفيش حذف لأي سؤال.
 */

const querySchema = z.object({
  subject: z.string().trim().min(2).max(100),
});

const submitSchema = z.union([
  z.object({
    question_id: z.string().uuid(),
    answer_text: z.string().trim().min(1).max(4000),
  }),
  // تقييم ذاتي بعد الكشف: الطالب يقول غلطت، فالسؤال يدخل «أخطائي».
  z.object({
    question_id: z.string().uuid(),
    self_mark: z.literal("wrong"),
  }),
]);

interface PracticeRow {
  id: string;
  subject: string;
  grade?: number | null;
  system?: string | null;
  track?: string | null;
  question: string;
  options: unknown;
  stage: string | null;
  year: number | null;
  derived_index: number | null;
  derived_agrees: boolean | null;
  derived_dispute_note: string | null;
  model_answer: string | null;
  correct_index?: number | null;
  explanation?: string | null;
  topic?: string | null;
}

/**
 * «بيّن من الفقرة الثانية…» سؤال من غير الفقرة اللي بيتكلم عنها = سؤال مستحيل.
 * النص متخزن في جدول `passages` ومربوط بـ`question_bank.passage_id`، وكان
 * الاستعلام فوق مش بيجيب العمود ده خالص، فالرد كان بيطلع السؤال لوحده.
 * (٢١ ديسمبر ٢٠٢٦ — لقطة المالك: «يبن من الفقرة الثانية» ومفيش فقرة فوقه.)
 */
async function passagesFor(
  admin: ReturnType<typeof createAdminClient>,
  rows: { passage_id?: string | null }[],
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.passage_id).filter((id): id is string => typeof id === "string" && id.length > 0))];
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const { data } = await admin.from("passages").select("id, text").in("id", ids);
  for (const item of (data ?? []) as { id: string; text: string | null }[]) {
    if (item.text && item.text.trim()) out.set(item.id, item.text.trim());
  }
  return out;
}

function optionsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/** GET: أسئلة مادة للتدريب المكتوب، من غير أي مفتاح في الرد. */
export async function GET(request: Request) {
  // قرار صاحب المشروع (21 ديسمبر): أسئلة الوزارة مفتوحة للكل من غير تسجيل.
  // الجلسة اختيارية هنا: اللي داخل بيسأل على خطته، والزائر بياخد الأسئلة بس.
  // الكتب التجارية مش من الباب ده أصلاً - الاستعلام تحت محصور في صفوف الوزارة.
  let student = null;
  try {
    student = await requireApiStudent();
  } catch {
    student = null;
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({ subject: url.searchParams.get("subject") ?? "" });
  if (!parsed.success) return Response.json({ error: "اختار مادة الأول." }, { status: 400 });

  // بُعد الصف (هجرة 062): المسجل من منهجه بس. الزائر بلا صف معروف
  // بياخد بركة تالتة القديمة (grade=null أو 3) زي ما كان قبل الهجرة —
  // لا خلط جوه المحاولة، وتحميل أولى/تانية ما بيغيّرش اللي الزائر شايفه.
  let gradeScope: StudentGradeScope = { grade: 3, system: "general", track: null };
  if (student) {
    // الزائر مفتوح بقرار المالك (21 ديسمبر)، لكن المسجل بيتخصص:
    // علمي علوم ما ياخدش أسئلة رياضيات وزارة من رابط مباشر.
    const guard = await assertSubjectAllowed(student.userId, parsed.data.subject);
    if (!guard.allowed) return subjectGuardResponse(guard);
    gradeScope = guard.personalization.gradeScope;
    const plan = await studentPlanFor(student.userId);
    if (!(await packageAllowed("student", plan.plan, student.userId))) {
      return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
    }
  }

  const admin = createAdminClient();
  // لغة الأسئلة = لغة دراسة الطالب المحفوظة في ملفه (الزائر عربي افتراضيًا)،
  // ومادة اللغة نفسها بلغتها. من غير الفلتر ده طبعات الوزارة العربي والفرنسي
  // والإنجليزي لنفس المادة كانت بتتخلط في امتحان واحد.
  const wantedLanguage = questionLanguageFor(parsed.data.subject, student?.studyLanguage);
  let ministryQuery = admin
    .from("question_bank")
    .select("id, subject, language, grade, system, track, question, options, options_latex, stage, year, figures, needs_figure, passage_id")
    .eq("subject", parsed.data.subject)
    // نفس حكم باقي مسارات الطالب: الحالة اللي مش من التلاتة المسموحة مالهاش
    // مكان هنا كمان، وإلا صف موقوف أو من غير إجابة كان هيوصل للطالب من الباب ده.
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    // كان هنا شرط `correct_index is null` - يعني أسئلة الوزارة اللي مالهاش
    // مفتاح مطبوع بس. والمشغّل اللي بعد كده ملّى مفاتيح الوزارة، فالشرط بقى
    // مالوش وجود: صفر من 774 صف وزارة، والقسم بيوري الطالب فاضي.
    // القرار (21 ديسمبر): أسئلة الوزارة تظهر بمفاتيحها، والطالب يجاوب ويتصحح.
    // الصف اللي بلا مفتاح بيفضل داخل برضه - بيتعامل كمكتوب.
    .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
    .eq("figure_quarantined", false)
    // العنوان بيقول «أسئلة الوزارة»، فالفلتر بيقول نفس الكلام.
    .like("source_book", `${MINISTRY_SOURCE_BOOK}%`)
    .or(questionLanguageOrFilter(wantedLanguage));
  for (const filter of gradeScopeOrFilters(gradeScope)) {
    ministryQuery = ministryQuery.or(filter);
  }
  const { data, error } = await ministryQuery.limit(60);

  if (error) return Response.json({ error: "مقدرناش نجيب الأسئلة دلوقتي." }, { status: 500 });

  // الشرط اللي مينفعش يتشال: السؤال اللي بيعتمد على رسم ولازم الطالب يشوفه،
  // ومفيش صورة مرفوعة معاه، مايتعرضش هنا. الصف نفسه مش موقوف؛ بس مكانه مش هنا.
  // نفس قاعدة الكويز بالحرف: الصف يتشال **بس** لو محتاج شكل ومفيش شكل مرفوع.
  // قبل كده كان الشرط «لازم يكون معاه شكل»، وده كان بيفضي القسم في ٩ مواد
  // كاملة لأن أسئلة الوزارة فيها مفيش صور — والطالب كان بيشوف «غير متاح».
  const withFigures = shuffle(
    ((data ?? []) as { id: string; subject: string; language?: string | null; grade?: number | null; system?: string | null; track?: string | null; question: string; options: unknown; stage: string | null; year: number | null; figures: unknown; needs_figure?: boolean | null }[]).filter((row) => {
      if (!rowVisibleToScope(row, gradeScope)) return false;
      // إعادة فحص اللغة على الصف نفسه، زي بوابة المصدر في البنك بالحرف.
      if (!rowMatchesQuestionLanguage(row.language, wantedLanguage)) return false;
      const count = Array.isArray(row.figures) ? row.figures.length : 0;
      if (row.needs_figure === true && count === 0) return false;
      return true;
    })
  ).slice(0, 10);

  // الشكل جزء من السؤال: بنوقّع مساراته هنا زي ورقة المدرس بالحرف. النسخة اللي
  // قبل دي كانت بتختار الصفوف اللي معاها شكل وترجّع السؤال بلا الشكل، فالطالب
  // بيقرا سؤال عن رسم مش شايفه — والتعليق اللي فوق كان بيقول الصح والكود بيعمل
  // العكس. الاتنين اتصلحوا مع بعض.
  const paths = new Set<string>();
  for (const row of withFigures) {
    // صف مش محتاج شكل بيوصل هنا و`figures` عنده null — لازم نتأكد إنها مصفوفة
    // قبل التوقيع، وإلا المسار كله بيرجع 500 (حصل في البناء المحلي 21 ديسمبر).
    for (const figure of (Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : [])) {
      if (figure?.path) paths.add(figure.path);
    }
  }
  const signed = new Map<string, string>();
  if (paths.size > 0) {
    const { data: urls } = await admin.storage
      .from("question-figures")
      .createSignedUrls([...paths], 14400);
    const storageBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1`;
    for (const item of urls ?? []) {
      // supabase-js بيرجّع signedURL (بحروف كبيرة) ومسار نسبي، مش رابط كامل.
      const raw = (item as { signedURL?: string; signedUrl?: string }).signedURL ?? item.signedUrl;
      if (item.path && raw) {
        signed.set(item.path, raw.startsWith("http") ? raw : `${storageBase}${raw}`);
      }
    }
  }

  // نص الفقرة/القطعة اللي السؤال بيشاور عليها، مرة واحدة لكل الأسئلة.
  const passageText = await passagesFor(admin, withFigures as { passage_id?: string | null }[]);

  // صف شكلُه مش موجود في المخزن مكانه مش هنا: السؤال بيتشال، مش بيتعرض ناقص.
  const questions = withFigures
    .map((row) => ({
      row,
      // `figures` ممكن تكون null على صف سليم مش محتاج شكل — بعد ما شيلنا فلتر
      // "لازم يكون فيه شكل"، الصفوف دي بتوصل هنا لأول مرة. لازم نتأكد إنها مصفوفة
      // قبل ما نلف عليها، وإلا القسم كله بيرجع 500 (حصل فعلًا في البناء المحلي).
      figures: (Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : [])
        .map((figure) => (figure?.path ? signed.get(figure.path) ?? null : null))
        .filter((url): url is string => Boolean(url))
        .map((url) => ({ url })),
    }))
    // كان هنا `.filter((item) => item.figures.length > 0)` — وكان بيرمي كل صف
    // بلا صورة بعد ما الفلترين الصح فوق خلصوا شغلهم (سطر الاستعلام + فلتر
    // needs_figure في الذاكرة). النتيجة: 1056 صف سليم مش محتاج شكل كان مخبّي
    // في قسم الوزارة وحده، مقابل 10 صف بس هو المفروض يخبّيهم.
    // الحجب مكانه فلتر needs_figure فوق، مش هنا.
    .map(({ row, figures }) => ({
      id: row.id,
      question: row.question,
      // الفقرة بتتبعت مع السؤال نفسه، والواجهة بترسمها فوقه.
      passage: (row as unknown as { passage_id?: string | null }).passage_id
        ? passageText.get((row as unknown as { passage_id?: string | null }).passage_id as string) ?? null
        : null,
      options: optionsOf(row.options),
      // النسخة الرياضية للاختيارات: السطح اللي بيرسم الاختيار لازم يقراها،
      // وإلا اختيار فيه ^ أو × بيتطبع بعلامات LaTeX الخام للطالب.
      options_latex: optionsOf((row as unknown as { options_latex?: unknown }).options_latex),
      stage: row.stage,
      year: row.year,
      figures,
    }));

  return Response.json({ questions });
}

/** POST: تسجيل إجابة الطالب، وبعدها بس نرجّع الإجابة المرجّحة وحالة الخلاف. */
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
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "اكتب إجابتك الأول." }, { status: 400 });

  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("question_bank")
    .select("id, subject, grade, system, track, question, options, stage, year, derived_index, derived_agrees, derived_dispute_note, model_answer, source_book, answer_status, correct_index, explanation, topic")
    .eq("id", parsed.data.question_id)
    .maybeSingle();

  if (error || !row) return Response.json({ error: "السؤال مش موجود." }, { status: 404 });

  const question = row as PracticeRow & { source_book?: string | null; answer_status?: string | null };
  // نفس بوابة GET بالحرف: الكشف هنا للإجابة المرجّحة، فصف تجاري أو
  // محجوز بمعرّفه ما يتكشفش من باب الوزارة (نظير إصلاح كشف بنك الطالب).
  if (
    !(question.source_book ?? "").trim().startsWith(MINISTRY_SOURCE_BOOK) ||
    !(PRINTABLE_ANSWER_STATUSES as readonly string[]).includes(question.answer_status ?? "")
  ) {
    return Response.json({ error: "السؤال مش موجود." }, { status: 404 });
  }
  if (!(await allowRequest("student-ministry-practice", student.userId, 3600, 120))) {
    return Response.json({ error: "كترت المحاولات. استنى شوية وجرّب تاني." }, { status: 429 });
  }
  // الكشف للمسجل بنفس التخصيص: سؤال بره مساره مش متاح، حتى بمعرّفه.
  const guard = await assertSubjectAllowed(student.userId, question.subject);
  if (!guard.allowed) {
    return Response.json({ error: "السؤال مش موجود." }, { status: 404 });
  }
  if (!rowVisibleToScope(question, guard.personalization.gradeScope)) {
    return Response.json({ error: "السؤال مش موجود." }, { status: 404 });
  }
  const options = optionsOf(question.options);
  // الإجابة المرجّحة: المفتاح المشتق لو موجود، وإلا إجابة الصف نفسها (model_answer).
  // من غير السقوط ده كان الطالب بيكتب إجابته ومايشوفش حاجة، لأن derived_index فاضي
  // في البنك كله — وده اللي كان مخلي الشاشة دي مقفولة من يوم ما اتكتبت.
  const derived =
    typeof question.derived_index === "number" && options[question.derived_index]
      ? options[question.derived_index]
      : (question.model_answer ?? null);

  const correctIndex =
    typeof question.derived_index === "number" && options[question.derived_index]
      ? question.derived_index
      : typeof question.correct_index === "number" && options[question.correct_index]
        ? question.correct_index
        : null;
  const explanation = buildExplanation({
    explanation: question.explanation,
    modelAnswer: question.model_answer,
    options,
    correctIndex,
    topic: question.topic,
    subject: question.subject,
    format: options.length >= 2 && correctIndex !== null ? "mcq" : "short_answer",
  }).text;

  if ("self_mark" in parsed.data) {
    // غلطة معلنة من الطالب بعد ما شاف الإجابة والتفسير: تدخل «أخطائي»
    // بالكاتب الموحّد. resurface عشان ضغطة متكررة ما تضخّمش العدّاد.
    const recorded = await recordStudentMistakes(
      admin,
      student.userId,
      [
        {
          subject: question.subject,
          topic: question.topic ?? null,
          question: question.question,
          options,
          correctIndex,
          format: options.length >= 2 && correctIndex !== null ? "mcq" : "short_answer",
          modelAnswer: question.model_answer ?? derived ?? "",
          explanation,
          answerStatus: question.answer_status ?? null,
        },
      ],
      "resurface"
    );
    return Response.json({ ok: true, queued: recorded.added + recorded.updated > 0 });
  }

  // eslint-disable-next-line
  await (admin.from("ministry_practice_answers") as any).insert({
    user_id: student.userId,
    question_id: question.id,
    subject: question.subject,
    answer_text: parsed.data.answer_text,
  });

  return Response.json({
    agreed: question.derived_agrees === true,
    disputed: question.derived_agrees === false,
    probable_answer: derived,
    correct_index: correctIndex,
    explanation,
    dispute_note: question.derived_agrees === false ? question.derived_dispute_note : null,
  });
}
