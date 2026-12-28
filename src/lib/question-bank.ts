import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PRINTABLE_ANSWER_STATUSES,
  questionLanguageFor,
  questionLanguageOrFilter,
  rowMatchesQuestionLanguage,
} from "@/lib/student-track";
import { shuffle } from "@/lib/shuffle";
import {
  mixReportFor,
  normalizeBand,
  selectMix,
  type DifficultyBand,
  type MixReport,
} from "@/lib/quiz-mix-core";
import { figurePathsOf } from "@/lib/quiz-figures";
import {
  gradeScopeOrFilters,
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { parallelPages } from "@/lib/perf-cache";
import {
  inList,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
} from "@/lib/source-books";

/**
 * بنك الأسئلة الجاهزة.
 *
 * الأسئلة بتتجمع من الكويزات اللي اتولدت واتفحصت فعلًا (بعد verifyQuizQuestions)،
 * فكل سؤال في البنك عدّى على نفس الفحص اللي بيعدي عليه سؤال الطالب. مفيش سؤال
 * بيتولد لحظة ما الطالب يطلب جولة: الجولة بتسحب من اللي موجود.
 */
export interface BankQuestion {
  id: string;
  subject: string;
  /** المرحلة الدراسية اللي السؤال بتاعها، زي «الثانوية العامة». */
  stage: string | null;
  /** سنة الامتحان الرسمي لو السؤال من ورقة سنة معينة. */
  year: number | null;
  topic: string | null;
  level: string;
  format: string;
  question: string;
  options: string[];
  correct_index: number | null;
  model_answer: string | null;
  scoring_points: number[];
  explanation: string | null;
  /** من كتب الشرح: printed_explanation من الكتاب، ai_explanation من عندنا. */
  explanation_source?: string | null;
  /** الخيارات اللي بتتحسب صح في صف اختياراته متطابقة نصًا. null = خيار واحد. */
  accepted_indices?: number[] | null;
  /** تقييم الصعوبة (هجرة 073). null = لسه من غير تقييم. */
  difficulty?: string | null;
  /** أشكال مقصوصة مرفوعة مع الصف: [{ path, page, w, h }]. */
  figures?: unknown;
  has_figure?: boolean | null;
  needs_figure?: boolean | null;
}

interface QuizQuestionLike {
  question?: string;
  format?: string;
  options?: string[];
  correct_index?: number | null;
  model_answer?: string | null;
  scoring_points?: number[];
  explanation?: string | null;
  topic?: string | null;
}

/** بيدخل أسئلة كويز مفحوص في البنك، وبيتجاهل المكرر بنفس النص. */
export async function harvestQuestions(
  admin: SupabaseClient,
  input: {
    subject: string;
    level: string;
    questions: QuizQuestionLike[];
    /** الناشرون اللي اترجع لهم كمرجع أسلوب وقت التوليد. سجل داخلي. */
    styleSources?: { publisher: string; book_type: string }[] | null;
    /** صف/نظام/شعبة الطالب اللي اتولد له السؤال (هجرة 062). */
    gradeScope?: StudentGradeScope | null;
  }
): Promise<number> {
  // الصعوبة بتتختم في عمودها (هجرة 073) بمعايير quiz-mix-core، وlevel
  // بيضل زي ما هو للتوافق. قبل تطبيق الهجرة الإدخال بالعمود بيفشل،
  // فبنعيد من غيره بدل ما الحصاد يضيع كله.
  const band = normalizeBand(input.level);
  const rows = (input.questions ?? [])
    .filter((q) => typeof q.question === "string" && q.question.trim().length > 0)
    .map((q) => ({
      subject: input.subject.trim().slice(0, 100),
      topic: q.topic ? String(q.topic).slice(0, 120) : null,
      level: input.level,
      difficulty: band,
      format: q.format ?? "mcq",
      question: q.question!.trim(),
      options: Array.isArray(q.options) ? q.options : [],
      correct_index: typeof q.correct_index === "number" ? q.correct_index : null,
      model_answer: q.model_answer ?? null,
      scoring_points: Array.isArray(q.scoring_points) ? q.scoring_points : [],
      explanation: q.explanation ?? null,
      question_hash: createHash("sha256").update(q.question!.trim()).digest("hex"),
      source: "quiz",
      style_sources: input.styleSources && input.styleSources.length > 0 ? input.styleSources : null,
      grade: input.gradeScope?.grade ?? null,
      system: input.gradeScope?.system ?? null,
      track: input.gradeScope?.track ?? null,
    }));

  if (rows.length === 0) return 0;

  // eslint-disable-next-line
  const bank = admin.from("question_bank") as any;
  const { error } = await bank.upsert(rows, { onConflict: "question_hash", ignoreDuplicates: true });
  if (!error) return rows.length;
  const legacyRows = rows.map(({ difficulty: _difficulty, ...rest }) => rest);
  const retry = await bank.upsert(legacyRows, { onConflict: "question_hash", ignoreDuplicates: true });
  return retry.error ? 0 : rows.length;
}

/**
 * أسئلة عشوائية لمادة ومستوى، من اللي موجود في البنك بس.
 *
 * الخلط (قرار إسلام 28 ديسمبر 2026): ٢٥٪ صور بقدر التوفر، والمستوى
 * المختار بيوزّع بتدرج موثق (quiz-mix-core) بدل فلتر `level` القديم
 * اللي كان بيقارن باسم الصف الدراسي فمبيطابقش حاجة. الأشكال بترجع
 * مع السؤال — قبل كده صف محتاج شكل وشكله مرفوع كان بيدخل الجولة
 * والشكل نفسه مش بيتبعت، فالطالب يشوف سؤال بيشاور على رسم مش موجود.
 */
export async function drawQuestions(
  admin: SupabaseClient,
  input: { subject: string; level?: DifficultyBand | null; stage?: string; year?: number; count: number; studyLanguage?: string | null; gradeScope?: StudentGradeScope | null; bookGateOpen?: boolean }
): Promise<{ questions: BankQuestion[]; mix: MixReport }> {
  const emptyMix = mixReportFor([], { level: input.level ?? null, requested: input.count });
  // بوابة المصدر (إصلاح تسريب جولة الامتحان): نفس حكم بنك الطالب والكويز.
  // الافتراضي مقفول؛ فشل قراءة البوابة = لا أسئلة (fail-closed)، والتجاري
  // غير الموثّق لا يصل لطالب عادي حتى لو حالته قابلة للطباعة.
  let sourceGate;
  try {
    sourceGate = await studentSourceGate(admin);
  } catch {
    return { questions: [], mix: emptyMix };
  }
  const bookGateOpen = input.bookGateOpen === true;
  const scope: StudentGradeScope = input.gradeScope ?? { grade: 3, system: "general", track: null };
  const buildQuery = (select: string, head = false) => {
    let query = admin
      .from("question_bank")
      .select(select, head ? { count: "exact", head: true } : undefined)
      .eq("subject", input.subject)
      // الجولة المصححة بتسحب بس السؤال اللي ليه مفتاح متحقق. أسئلة الوزارة
      // المنقولة زي ما هي مالهاش مفتاح مطبوع، فمكانها «تدريب على أسئلة
      // الوزارة» مش جولة مصححة — الطالب مايتقالهوش غلط في سؤال بلا مفتاح.
      //
      // المفتاح يتحقق بطريقتين: إما مفتاح مطبوع في الورقة نفسها (correct_index)،
      // أو إجابة مشتقة اتفق عليها نموذج تاني من عيلة مختلفة (derived_agrees).
      // اللي اختلفوا عليه مايدخلش جولة مصححة؛ مكانه وضع الإجابة المكتوبة.
      .or("correct_index.not.is.null,derived_agrees.is.true")
      // نفس بوابة الكويز والورقة: الحالة اللي مش من التلاتة المسموحة مالهاش مكان
      // في جولة مصححة، والسؤال اللي محتاج شكل ومفيش شكل مرفوع مايتعرضش للطالب هنا.
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      // حالة الصف: الفاضي معناه «مسموح»، زي isPrintable بالحرف. و`.neq` هنا
      // كانت هتستبعد الـnull (NULL <> 'held' مش true)، فتخلّي الجولة شبه فاضية.
      .or("row_state.is.null,row_state.eq.ready")
      .eq("format", "mcq")
      .or(sourceGate.hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(sourceGate.hidden)}` : "source_book.not.is.null,source_book.is.null")
      // لغة دراسة الطالب المحفوظة تحكم الجولة كلها — لا خلط طبعات في محاولة.
      .or(questionLanguageOrFilter(questionLanguageFor(input.subject, input.studyLanguage)));
    // بُعد الصف (هجرة 062): الجولة من منهج الطالب بس، والقديم null
    // لتالتة فقط. بلا نطاق (مستدعي قديم) = تالتة القديمة، مش البنك كله.
    if (!bookGateOpen) query = query.or(regularStudentSourceFilter(sourceGate));
    for (const filter of gradeScopeOrFilters(scope)) query = query.or(filter);
    if (input.stage) query = query.eq("stage", input.stage);
    if (input.year) query = query.eq("year", input.year);
    return query;
  };

  // نافذة عشوائية من البركة كلها بدل أول 400 صف بلا ترتيب: الحد القديم
  // كان بيحصر الجولة في شريحة واحدة من الجدول مهما كبر البنك.
  const WINDOW = 1000;
  const { count: poolCount } = await buildQuery("id", true).abortSignal(AbortSignal.timeout(10000));
  const offset =
    typeof poolCount === "number" && poolCount > WINDOW
      ? Math.floor(Math.random() * (poolCount - WINDOW + 1))
      : 0;
  const fetchWindow = async (withDifficulty: boolean) => {
    const columns =
      "id, subject, language, grade, system, track, stage, year, topic, level, format, question, options, correct_index, derived_index, derived_agrees, model_answer, scoring_points, explanation, source_book, has_figure, needs_figure, figures" +
      (withDifficulty ? ", difficulty" : "");
    return buildQuery(columns)
      .order("id", { ascending: true })
      .range(offset, offset + WINDOW - 1)
      .abortSignal(AbortSignal.timeout(15000));
  };
  // عمود difficulty بييجي مع هجرة 073؛ قبل تطبيقها القراءة بيه بتفشل
  // فبنعيد من غيره والمستوى بييجي من level القديم لو حرفيًا اسم مستوى.
  let { data, error } = await fetchWindow(true);
  if (error) {
    ({ data, error } = await fetchWindow(false));
  }
  if (error || !data) return { questions: [], mix: emptyMix };

  // المفتاح المشتق بيتحوّل لمفتاح الجولة، عشان التصحيح يمشي على مسار واحد.
  const keyed = (data as unknown as (BankQuestion & { derived_index?: number | null; derived_agrees?: boolean | null })[]).map((q) => ({
    ...q,
    correct_index:
      typeof q.correct_index === "number"
        ? q.correct_index
        : q.derived_agrees && typeof q.derived_index === "number"
          ? q.derived_index
          : null,
  }));

  const wantedLanguage = questionLanguageFor(input.subject, input.studyLanguage);
  const servable = keyed.filter(
    (q) =>
      q.correct_index !== null &&
      // سؤال محتاج شكل وشكله مش مرفوع مايتعرضش، حتى لو عدّى من الاستعلام.
      !(q.needs_figure === true && figurePathsOf(q.figures).length === 0) &&
      sourceAllowedForStudent((q as { source_book?: string | null }).source_book ?? null, sourceGate, bookGateOpen) &&
      rowVisibleToScope(q as { grade?: number | null; system?: string | null; track?: string | null }, scope) &&
      rowMatchesQuestionLanguage((q as { language?: string | null }).language, wantedLanguage)
  );
  const { picked, report } = selectMix(
    servable.map((q) => ({
      q,
      band: normalizeBand(q.difficulty, q.level),
      hasImage: figurePathsOf(q.figures).length > 0,
    })),
    { count: input.count, level: input.level ?? null }
  );
  return { questions: picked.map((item) => item.q), mix: report };
}

/** المواد اللي فيها أسئلة فعلًا، للاختيار في الشاشة. */
async function loadBankSubjects(): Promise<
  { subject: string; count: number; grade: number | null; system: string | null; track: string | null }[]
> {
  const admin = createAdminClient();
  // نفس بوابة الجولة: عدد الأسئلة المعروض هو اللي فعلاً بينفع يتصحح عليه،
  // مش كل اللي في البنك. الأسئلة بلا مفتاح مكانها وضع الإجابة المكتوبة.
  // صفحات `.range()`: سقف PostgREST ألف صف في الرد، و`.limit(2000)` كانت
  // بتعدّ أول ألف صف من كل المواد فأعداد شاشة الجولة مقتطعة.
  // إصلاح أداء: المسح ده كان متسلسل ومن غير كاش في كل فتح لصفحة الجولة؛
  // دلوقتي صفحات متوازية والنتيجة في Data Cache ٣٠ دقيقة.
  const buildQuery = (select: string, head = false) =>
    admin
      .from("question_bank")
      .select(select, head ? { count: "exact", head: true } : undefined)
      .or("correct_index.not.is.null,derived_agrees.is.true")
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      // حالة الصف: الفاضي معناه «مسموح»، زي isPrintable بالحرف. و`.neq` هنا
      // كانت هتستبعد الـnull (NULL <> 'held' مش true)، فتخلّي الجولة شبه فاضية.
      .or("row_state.is.null,row_state.eq.ready")
      .eq("format", "mcq");

  const { count: total, error: countError } = await buildQuery("id", true).abortSignal(
    AbortSignal.timeout(15000)
  );
  if (countError || typeof total !== "number") {
    throw new Error("bank subjects: count query failed", {
      cause: countError ?? undefined,
    });
  }
  const totalPages = Math.max(1, Math.ceil(total / 1000));
  const data = await parallelPages<{
    subject: string;
    grade: number | null;
    system: string | null;
    track: string | null;
  }>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * 1000;
    const page = await buildQuery("subject, grade, system, track")
      .order("id", { ascending: true })
      .range(from, from + 999)
      .abortSignal(AbortSignal.timeout(20000));
    if (page.error || !page.data) {
      throw new Error("bank subjects: page query failed", {
        cause: page.error ?? undefined,
      });
    }
    return page.data as {
      subject: string;
      grade: number | null;
      system: string | null;
      track: string | null;
    }[];
  });
  const counts = new Map<string, { subject: string; count: number; grade: number | null; system: string | null; track: string | null }>();
  for (const row of data) {
    const key = `${row.subject}\u0000${row.grade ?? ""}\u0000${row.system ?? ""}\u0000${row.track ?? ""}`;
    const current = counts.get(key) ?? { subject: row.subject, count: 0, grade: row.grade ?? null, system: row.system ?? null, track: row.track ?? null };
    current.count += 1;
    counts.set(key, current);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

async function loadBankSubjectsCached(): Promise<
  { subject: string; count: number; grade: number | null; system: string | null; track: string | null }[]
> {
  // جدول ملخص SQL (migration 048) أولًا؛ المسح احتياطي لو الملخص فاضي.
  // من هجرة 062 الملخص ببُعد الصف/النظام/الشعبة، والتجميع لطالب
  // بعينه بيحصل في الذاكرة — عدّاد جولة أولى ما بيجمعش تالتة.
  const admin = createAdminClient();
  type CacheRow = {
    subject: string;
    count: number;
    grade?: number | null;
    system?: string | null;
    track?: string | null;
  };
  const graded = await admin
    .from("bank_subjects_cache" as never)
    .select("subject, count, grade, system, track")
    .order("count", { ascending: false })
    .abortSignal(AbortSignal.timeout(5000));
  if (!graded.error && graded.data && graded.data.length > 0) {
    return (graded.data as unknown as CacheRow[]).map((row) => ({
      subject: row.subject,
      count: Number(row.count),
      grade: row.grade ?? null,
      system: row.system ?? null,
      track: row.track ?? null,
    }));
  }
  if (graded.error) {
    const legacy = await admin
      .from("bank_subjects_cache" as never)
      .select("subject, count")
      .order("count", { ascending: false })
      .abortSignal(AbortSignal.timeout(5000));
    if (!legacy.error && legacy.data && legacy.data.length > 0) {
      return (legacy.data as unknown as CacheRow[]).map((row) => ({
        subject: row.subject,
        count: Number(row.count),
        grade: null,
        system: null,
        track: null,
      }));
    }
  }
  return loadBankSubjects();
}

const cachedBankSubjects = unstable_cache(loadBankSubjectsCached, ["bank-subjects-v3"], {
  revalidate: 1800,
  tags: ["bank-subjects"],
});

export async function bankSubjects(
  _admin?: SupabaseClient,
  scope: StudentGradeScope = { grade: 3, system: "general", track: null }
): Promise<{ subject: string; count: number }[]> {
  void _admin;
  const rows = await cachedBankSubjects();
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!rowVisibleToScope(row, scope)) continue;
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + row.count);
  }
  return [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);
}
