import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { getStudentContext, requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { canReadBooks } from "@/lib/books-gate";
import {
  inList,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
} from "@/lib/source-books";
import { PRINTABLE_ANSWER_STATUSES, questionLanguageFor, rowMatchesQuestionLanguage } from "@/lib/student-track";
import { assertSubjectAllowed, subjectGuardResponse } from "@/lib/student-personalization";
import { allowRequest } from "@/lib/rate-limit";
import { buildExplanation } from "@/lib/explanation-core";
import { recordStudentMistakes } from "@/lib/student-mistakes";
import { resolveCorrectIndex } from "@/lib/answer-index";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import { parallelPages, swrCache } from "@/lib/perf-cache";
import { aggregateChapters, POSTGREST_PAGE_SIZE } from "@/lib/quiz-pool-core";
import {
  gradeScopeKey,
  gradeScopeOrFilters,
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";

export const runtime = "nodejs";

/**
 * «بنك الأسئلة» للطالب — تصفّح بنفسه بدل ما يستنى ورقة.
 *
 * القاعدة اللي بتحكم الملف ده: **نفس شروط البوابة بالحرف**. أي صف مش ظاهر
 * للطالب في الكويز مش بيظهر هنا. الشرط مش مكتوب هنا — بيتنفّذ بـ`isPrintable`
 * ونفس سلسلة الفلاتر اللي في `printableCountsBySubject`، عشان مايبقاش فيه
 * استعلام تاني بيفتح باب ورا الحجب.
 *
 * ومفيش إجابة في الرد: `GET` بيرجّع السؤال واختياراته بس. الكشف في `POST`
 * بعد ما الطالب يختار — نفس قاعدة شاشة الوزارة.
 */

const listSchema = z.object({
  subject: z.string().trim().min(2).max(100),
  page: z.coerce.number().int().min(0).max(2000).default(0),
});

const PAGE_SIZE = 20;

const revealSchema = z.object({
  question_id: z.string().uuid(),
  choice_index: z.number().int().min(0).max(9),
});

interface Row {
  id: string;
  subject: string | null;
  language: string | null;
  question: string;
  options: unknown;
  options_latex: unknown;
  figures: unknown;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  answer_status: string;
  model_answer: string | null;
  parts: unknown;
  answer_confirmed: boolean | null;
  row_state: string | null;
  correct_index: number | null;
  preferred: boolean | null;
  passage_id: string | null;
  source_book: string | null;
  topic: string | null;
  grade?: number | null;
  system?: string | null;
  track?: string | null;
}

function stringsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * نفس الفلتر اللي الكويز بيسأله قبل `isPrintable`: صف بأجزاء أو مفتاح مش رقمي
 * أو أقل من اختيارين مش سؤال اختيار من متعدد، ومكانه مش هنا.
 */
function quizShaped(row: Row): boolean {
  const options = stringsOf(row.options);
  return (
    options.length >= 2 &&
    typeof row.correct_index === "number" &&
    !(Array.isArray(row.parts) && row.parts.length > 0)
  );
}

async function loadBankRows(
  subject: string,
  gateOpen: boolean,
  studyLanguage: string,
  gradeScope: StudentGradeScope
): Promise<Row[]> {
  const admin = createAdminClient();
  const gate = await studentSourceGate(admin);
  const hidden = gate.hidden;

  // PostgREST سقفه 1000 صف في الرد الواحد مهما كان الـlimit: `.limit(4000)`
  // كانت بترجع أول 1000 بس، ففيزياء (2,097 في العدّاد) ظهرت 961 في البنك.
  // الصفحات بترتيب ثابت، ومتوازية بحد ٦ بعد عدّ خفيف (إصلاح أداء: كانت
  // متسلسلة وبتعيد جلب المادة كلها بنصوصها في كل طلب من غير كاش).
  const buildQuery = (select: string, head = false) => {
    let query = admin
      .from("question_bank_light" as never)
      .select(select, head ? { count: "exact", head: true } : undefined)
      .eq("subject", subject)
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,first_figure.not.is.null")
      .or("has_model_answer.eq.true,parts_count.gt.0")
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      .or("preferred.is.null,preferred.eq.true")
      .or(
        hidden.length > 0
          ? `source_book.is.null,source_book.not.in.${inList(hidden)}`
          : "source_book.not.is.null,source_book.is.null"
      );

    // نفس بوابة المصدر اللي الكويز بيسألها (lib/source-books): الطالب العادي
    // يشوف الوزاري الرسمي والأصلي الداخلي والمرخّص الموثّق بس، والتجاري غير
    // الموثّق محجوب. الافتراضي مقفول، والغياب مش فتح.
    if (!gateOpen) query = query.or(regularStudentSourceFilter(gate));
    // بُعد الصف (هجرة 062): تصفح البنك من منهج الطالب بس.
    for (const filter of gradeScopeOrFilters(gradeScope)) {
      query = query.or(filter);
    }
    return query;
  };

  const { count: total, error: countError } = await buildQuery("id", true).abortSignal(
    AbortSignal.timeout(15000)
  );
  if (countError || typeof total !== "number") {
    throw new Error("bank rows: count query failed", { cause: countError ?? undefined });
  }
  const PAGE = 1000;
  const totalPages = Math.max(1, Math.ceil(total / PAGE));
  // View خفيفة (migration 047): بلا model_answer/parts/figures كاملة.
  const columns =
    "id, subject, topic, language, grade, system, track, question, options, options_latex, first_figure, has_figure, needs_figure, answer_status, has_model_answer, parts_count, parts_missing_answer, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book";
  const data = await parallelPages<Row>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * PAGE;
    const page = await buildQuery(columns)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1)
      .abortSignal(AbortSignal.timeout(20000));
    if (page.error || !page.data) {
      throw new Error("bank rows: page query failed", { cause: page.error ?? undefined });
    }
    return (page.data as unknown as (Row & {
      first_figure?: unknown;
      has_model_answer?: boolean;
      parts_count?: number;
      parts_missing_answer?: boolean;
    })[]).map((row) => ({
      ...row,
      figures: row.first_figure ? [row.first_figure] : [],
      model_answer: row.has_model_answer ? "x" : null,
      parts:
        row.parts_count && row.parts_count > 0
          ? Array.from({ length: row.parts_count }, () => ({
              answer: row.parts_missing_answer ? "" : "x",
            }))
          : null,
    })) as unknown as Row[];
  });
  // فلتر اللغة: سكربت البوابة بيشيل أي صف لغته مش لغة المادة (`scripts-gate2.ts`
  // سطر ٢٥)، وبدونه قسم الأحياء بيعرض أسئلة بالإنجليزي. أول صف ظهر في الإنتاج
  // كان «Study the figure…» تحت الأحياء — ده اللي كشف النقص.
  // لغة دراسة الطالب المحفوظة، ومادة اللغة نفسها بلغتها — لا خلط في القائمة.
  const wanted = questionLanguageFor(subject, studyLanguage);
  return data
    // إعادة فحص بوابة المصدر على الصف نفسه، زي عدّاد المواد بالحرف.
    .filter((row) => sourceAllowedForStudent(row.source_book, gate, gateOpen))
    .filter((row) => rowVisibleToScope(row, gradeScope))
    .filter((row) => rowMatchesQuestionLanguage(row.language, wanted))
    .filter((row) => quizShaped(row) && isPrintable(row as unknown as BankQuestion, true).ok);
}

// صفوف المادة بتتخزن ١٠ دقائق في ذاكرة الـinstance (لكل وضع بوابة لوحده)
// وstale بيتخدم أثناء التحديث: تصفح الفصول والصفحات مايعيدش جلب المادة
// كلها من قاعدة البيانات في كل ضغطة. الصفوف دي سيرفر بس — الرد بيتصفى
// قبل ما يطلع (مفيش إجابة في GET).
const cachedBankRows = swrCache<string, Row[]>(10 * 60 * 1000, async (key) => {
  const [subject, gate, studyLanguage, grade, system, track] = key.split("\u0000");
  return loadBankRows(subject, gate === "open", studyLanguage || "ar", {
    grade: grade ? Number(grade) : null,
    system: system || null,
    track: track || null,
  });
});

async function bankRows(
  subject: string,
  studyLanguage: string,
  gradeScope: StudentGradeScope
): Promise<Row[]> {
  const gateOpen = canReadBooks(await callerEmail());
  return cachedBankRows(
    `${subject}\u0000${gateOpen ? "open" : "closed"}\u0000${studyLanguage}\u0000${gradeScopeKey(gradeScope)}`
  );
}

async function callerEmail(): Promise<string | null> {
  try {
    const context = await getStudentContext();
    return context?.email ?? null;
  } catch {
    return null;
  }
}

async function requireStudent() {
  try {
    return { student: await requireApiStudent(), response: null };
  } catch (error) {
    const response =
      studentAuthErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
    return { student: null, response };
  }
}

export async function GET(request: Request) {
  // صفحة البنك للطالب المسجل، والـAPI لازم يقول نفس الكلام: من غير الحارس
  // ده أي حد من غير حساب كان بيصفح الأسئلة ويكشف إجاباتها صفحة صفحة.
  const { student, response: authResponse } = await requireStudent();
  if (!student) return authResponse;
  // تصفح البنك وكشف الإجابات بسقف لكل طالب: من غيره حساب واحد ينسخ
  // البنك القابل للخدمة كله صفحة صفحة وإجابة إجابة.
  if (!(await allowRequest("student-bank-browse", student.userId, 60, 30))) {
    return Response.json({ error: "تصفح كتير في وقت قصير. استنى دقيقة وكمل." }, { status: 429 });
  }
  const url = new URL(request.url);
  const parsed = listSchema.safeParse({
    subject: url.searchParams.get("subject") ?? "",
    page: url.searchParams.get("page") ?? 0,
  });
  if (!parsed.success) return Response.json({ error: "اختار مادة الأول." }, { status: 400 });

  const guard = await assertSubjectAllowed(student.userId, parsed.data.subject);
  if (!guard.allowed) return subjectGuardResponse(guard);

  // وضع الفصول من جدول ملخص SQL (migration 048) أولًا: مسح المادة كاملة
  // كان بيفشل 503 تحت ضغط القاعدة. الملخص أعداد فقط، مفيش نص سؤال.
  if (url.searchParams.get("chapters") === "1") {
    const gateOpen = canReadBooks(await callerEmail());
    const admin = createAdminClient();
    // كاش الفصول مصفّح كامل: قراءته بلا تصفح كانت بتتقطع عند سقف
    // PostgREST (1000 فصل) فإجمالي أحياء ظهر 5,255 بدل مجموع الكاش،
    // وعدّاد المادة من نفس ملخص SQL (migration 048) بقى مش مطابق.
    // دلوقتي كل الصفوف بتتجاب وبتتجمع بـaggregateChapters، فالإجمالي
    // مجموع الفصول + بلا فصل من نفس المصدر.
    // فصول ببُعد الصف (هجرة 062): كاش الفصول القديم grade=null
    // بيتعامل كتالتة، فطالب أولى ما بياخدش فصول تالتة من الكاش.
    const chaptersScope = guard.personalization.gradeScope;
    let chaptersCountQuery = admin
      .from("bank_chapters_cache" as never)
      .select("topic", { count: "exact", head: true })
      .eq("gate_open", gateOpen)
      .eq("subject", parsed.data.subject);
    for (const filter of gradeScopeOrFilters(chaptersScope)) {
      chaptersCountQuery = chaptersCountQuery.or(filter);
    }
    const { count: cacheCount, error: cacheCountError } = await chaptersCountQuery.abortSignal(
      AbortSignal.timeout(5000)
    );
    if (!cacheCountError && typeof cacheCount === "number" && cacheCount > 0) {
      try {
        const pages = Math.max(1, Math.ceil(cacheCount / POSTGREST_PAGE_SIZE));
        const cacheRows = await parallelPages<{ topic: string | null; count: number }>(
          pages,
          6,
          async (pageIndex) => {
            const from = pageIndex * POSTGREST_PAGE_SIZE;
            let pageQuery = admin
              .from("bank_chapters_cache" as never)
              .select("topic, count")
              .eq("gate_open", gateOpen)
              .eq("subject", parsed.data.subject);
            for (const filter of gradeScopeOrFilters(chaptersScope)) {
              pageQuery = pageQuery.or(filter);
            }
            const page = await pageQuery
              .order("count", { ascending: false })
              .order("topic", { ascending: true })
              .range(from, from + POSTGREST_PAGE_SIZE - 1)
              .abortSignal(AbortSignal.timeout(10000));
            if (page.error || !page.data) throw new Error("chapters cache page failed");
            return page.data as unknown as { topic: string | null; count: number }[];
          }
        );
        const summary = aggregateChapters(cacheRows);
        return Response.json({ subject: parsed.data.subject, ...summary });
      } catch {
        // فشل تصفح الكاش بيقع على حساب الصفوف تحت، مش على إجمالي ناقص.
      }
    }
  }

  let rows: Row[];
  try {
    rows = await bankRows(
      parsed.data.subject,
      student.studyLanguage,
      guard.personalization.gradeScope
    );
  } catch {
    // بوابة الكتب fail-closed: لو مقدرناش نقرا الكتب المقفولة منخدمش حاجة
    // بدل ما نخدم كتاب مقفول بالغلط (انظر lib/source-books).
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
  }
  // وضع الفصول: أعداد فقط لكل فصل/موضوع، من غير أي نص سؤال أو إجابة —
  // الطالب بيختار المادة والفصول والإعدادات الأول، والأسئلة ما بتتحمّلش
  // للواجهة قبل ما يضغط «ابدأ الاختبار».
  if (url.searchParams.get("chapters") === "1") {
    const byTopic = new Map<string, number>();
    let untopiced = 0;
    for (const row of rows) {
      const topic = row.topic?.trim();
      if (!topic) { untopiced++; continue; }
      byTopic.set(topic, (byTopic.get(topic) ?? 0) + 1);
    }
    return Response.json({
      subject: parsed.data.subject,
      total: rows.length,
      untopiced,
      chapters: [...byTopic.entries()]
        .map(([topic, count]) => ({ topic, count }))
        .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic, "ar")),
    });
  }
  const start = parsed.data.page * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);

  // الأشكال الكاملة لصفحة العرض بس (٢٠ صف): الصفوف المخزنة خفيفة فيها
  // أول شكل بس، والسؤال ممكن يكون له أكتر من شكل.
  const admin = createAdminClient();
  if (pageRows.length > 0) {
    const { data: fullFigures } = await admin
      .from("question_bank")
      .select("id, figures")
      .in("id", pageRows.map((row) => row.id))
      .abortSignal(AbortSignal.timeout(8000));
    const byId = new Map(
      ((fullFigures ?? []) as { id: string; figures: unknown }[]).map((row) => [
        row.id,
        row.figures,
      ])
    );
    for (const row of pageRows) {
      if (byId.has(row.id)) row.figures = byId.get(row.id);
    }
  }
  // الشكل جزء من السؤال: مساراته بتتوقّع هنا زي باقي شاشات الطالب.
  const paths = new Set<string>();
  for (const row of pageRows) {
    for (const figure of Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : []) {
      if (figure?.path) paths.add(figure.path);
    }
  }
  const signed = new Map<string, string>();
  if (paths.size > 0) {
    const { data: urls } = await admin.storage.from("question-figures").createSignedUrls([...paths], 14400);
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1`;
    for (const item of urls ?? []) {
      const raw = (item as { signedURL?: string; signedUrl?: string }).signedURL ?? item.signedUrl;
      if (item.path && raw) signed.set(item.path, raw.startsWith("http") ? raw : `${base}${raw}`);
    }
  }

  return Response.json({
    subject: parsed.data.subject,
    // العدد الكلي من عدّاد البوابة نفسه، مش من طول الصفحة.
    total: rows.length,
    page: parsed.data.page,
    page_size: PAGE_SIZE,
    has_more: start + PAGE_SIZE < rows.length,
    questions: pageRows.map((row) => ({
      id: row.id,
      question: row.question,
      options: stringsOf(row.options),
      options_latex: stringsOf(row.options_latex),
      figures: (Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : [])
        .map((figure) => (figure?.path ? signed.get(figure.path) ?? null : null))
        .filter((value): value is string => Boolean(value))
        .map((value) => ({ url: value })),
    })),
  });
}

export async function POST(request: Request) {
  const { student, response: authResponse } = await requireStudent();
  if (!student) return authResponse;
  if (!(await allowRequest("student-bank-reveal", student.userId, 60, 60))) {
    return Response.json({ error: "كشف إجابات كتير في وقت قصير. استنى دقيقة وكمل." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = revealSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });

  const admin = createAdminClient();
  const { data } = await admin
    .from("question_bank")
    .select(
      "id, subject, topic, language, grade, system, track, question, options, options_latex, figures, has_figure, needs_figure, answer_status, model_answer, parts, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book, explanation, accepted_indices"
    )
    .eq("id", parsed.data.question_id)
    .abortSignal(AbortSignal.timeout(8000))
    .maybeSingle();

  const row = data as unknown as (Row & { explanation: string | null }) | null;
  // الكشف ممنوع على صف مش من البوابة: لو مش ظاهر للطالب، إجابته مش من حقه.
  if (!row || !quizShaped(row) || !isPrintable(row as unknown as BankQuestion, true).ok) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }
  if (parsed.data.choice_index >= stringsOf(row.options).length) {
    return Response.json({ error: "الاختيار ده مش من اختيارات السؤال." }, { status: 400 });
  }
  // مادة السؤال لازم تكون من مسار الطالب، وبلا مادة = مش متاح:
  // الكشف ما يعديش على صف بره التخصيص الموحد.
  if (!row.subject) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }
  const guard = await assertSubjectAllowed(student.userId, row.subject);
  if (!guard.allowed) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }
  // بُعد الصف: كشف إجابة سؤال من صف تاني بمعرّفه ممنوع زي القائمة.
  if (!rowVisibleToScope(row, guard.personalization.gradeScope)) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }

  // نفس بوابة الكتب اللي GET بيطبقها (تدقيق 22 ديسمبر): قبل كده الكشف كان
  // بيعدي على أي صف قابل للطباعة حتى لو كتابه مقفول serving أو تجاري
  // والبوابة مقفولة على الطالب — يعني معرّف سؤال واحد كان بيكشف إجابته
  // وشرحه بره البوابة. الفشل هنا بيقفل (503) مش بيفتح.
  let gate;
  try {
    gate = await studentSourceGate(admin);
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
  }
  const gateOpen = canReadBooks(await callerEmail());
  // نفس حكم القائمة بالحرف: داخلي/وزاري/مرخّص موثّق يعدّي للطالب العادي،
  // وتجاري غير موثّق أو كتاب مقفول serving أو بلا مصدر مايتكشفش.
  if (!sourceAllowedForStudent(row.source_book ?? null, gate, gateOpen)) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }

  // الكشف بعد اختيار الطالب بس: الصح أخضر واختياره الغلط أحمر في
  // الواجهة، وتفسير مضمون حتى لو صف البنك فارغ/قصير/عام، والغلطة
  // تدخل «أخطائي» بالكاتب الموحّد (resurface: كشف متكرر ما يضخّمش).
  const options = stringsOf(row.options);
  const resolved = resolveCorrectIndex({
    options,
    answerText: row.model_answer ?? "",
    stored: row.correct_index,
    acceptedIndices: (row as { accepted_indices?: number[] | null }).accepted_indices ?? null,
  });
  const isCorrect = resolved.accepted.includes(parsed.data.choice_index);
  const explanation = buildExplanation({
    explanation: row.explanation,
    modelAnswer: row.model_answer,
    options,
    correctIndex: resolved.index,
    chosenIndex: parsed.data.choice_index,
    topic: row.topic,
    subject: row.subject,
    format: "mcq",
  }).text;
  let queued = false;
  if (!isCorrect && resolved.index !== null) {
    const recorded = await recordStudentMistakes(
      admin,
      student.userId,
      [
        {
          subject: row.subject,
          topic: row.topic,
          question: row.question,
          options,
          correctIndex: resolved.index,
          chosenIndex: parsed.data.choice_index,
          format: "mcq",
          modelAnswer: row.model_answer ?? "",
          explanation,
          answerStatus: row.answer_status ?? null,
        },
      ],
      "resurface"
    );
    queued = recorded.added + recorded.updated > 0;
  }

  return Response.json({
    id: row.id,
    chosen_index: parsed.data.choice_index,
    correct_index: resolved.index,
    accepted_indices: resolved.accepted,
    is_correct: isCorrect,
    explanation,
    queued_to_mistakes: queued,
  });
}
