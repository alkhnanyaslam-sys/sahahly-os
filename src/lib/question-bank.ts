import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";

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
  }
): Promise<number> {
  const rows = (input.questions ?? [])
    .filter((q) => typeof q.question === "string" && q.question.trim().length > 0)
    .map((q) => ({
      subject: input.subject.trim().slice(0, 100),
      topic: q.topic ? String(q.topic).slice(0, 120) : null,
      level: input.level,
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
    }));

  if (rows.length === 0) return 0;

  // eslint-disable-next-line
  const bank = admin.from("question_bank") as any;
  const { error } = await bank.upsert(rows, { onConflict: "question_hash", ignoreDuplicates: true });
  return error ? 0 : rows.length;
}


/**
 * صفحات حقيقية بدل سقف صامت.
 *
 * PostgREST بيرجّع ١٠٠٠ صف كحد أقصى للاستعلام الواحد مهما كان `limit`، فأي
 * `.limit(400)` أو `.limit(2000)` بعديه فلترة أو خلط في الذاكرة معناه إن الكود
 * شايف أول ١٠٠٠ صف بس. اللي بعديهم مش مرفوضين — هم بس مش موصولين.
 */
const FETCH_PAGE_SIZE = 1000;
/** ٤٠ صفحة = ٤٠ ألف صف، شبكة أمان مش سقف عمل. */
const FETCH_MAX_PAGES = 40;

export async function fetchAllPages<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < FETCH_MAX_PAGES; page += 1) {
    const from = page * FETCH_PAGE_SIZE;
    const { data, error } = await build(from, from + FETCH_PAGE_SIZE - 1);
    if (error || !data) break;
    out.push(...data);
    if (data.length < FETCH_PAGE_SIZE) break;
  }
  return out;
}

/** أسئلة عشوائية لمادة ومستوى، من اللي موجود في البنك بس. */
export async function drawQuestions(
  admin: SupabaseClient,
  input: { subject: string; level?: string; stage?: string; year?: number; count: number }
): Promise<BankQuestion[]> {
  const build = (from: number, to: number) => {
    let query = admin
    .from("question_bank")
    .select("id, subject, stage, year, topic, level, format, question, options, correct_index, derived_index, derived_agrees, model_answer, scoring_points, explanation")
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
    .eq("format", "mcq");
    if (input.level) query = query.eq("level", input.level);
    if (input.stage) query = query.eq("stage", input.stage);
    if (input.year) query = query.eq("year", input.year);
    return query.range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>;
  };

  // كل الصفوف المطابقة، مش أول ٤٠٠ — الخلط والاختيار بعد كده على المجموعة كلها.
  const data = await fetchAllPages<unknown>(build);
  if (data.length === 0) return [];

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

  // البوابة هنا مش بتسأل عن الخيارات خالص: الصف اللي اختياراته فاضية أو ناقصة
  // كان بيتعرض للطالب ومش لاقي يختار، والمفتاح اللي بره نطاق الاختيارات كان
  // بيصحّح على خيار مش موجود. الشرط على الحقول اللي التصحيح بيعتمد عليها.
  const usable = keyed.filter((q) => {
    if (q.correct_index === null) return false;
    const options = Array.isArray(q.options) ? q.options : [];
    if (options.length < 4) return false;
    if (q.correct_index < 0 || q.correct_index >= options.length) return false;
    return options.every((option) => typeof option === "string" && option.trim().length > 0);
  });
  const shuffled = usable.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, input.count);
}

/** المواد اللي فيها أسئلة فعلًا، للاختيار في الشاشة. */
export async function bankSubjects(admin: SupabaseClient): Promise<{ subject: string; count: number }[]> {
  // نفس بوابة الجولة: عدد الأسئلة المعروض هو اللي فعلاً بينفع يتصحح عليه،
  // مش كل اللي في البنك. الأسئلة بلا مفتاح مكانها وضع الإجابة المكتوبة.
  const data = await fetchAllPages<{ subject: string }>((from, to) =>
    admin
      .from("question_bank")
      .select("subject")
      .or("correct_index.not.is.null,derived_agrees.is.true")
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      // حالة الصف: الفاضي معناه «مسموح»، زي isPrintable بالحرف. و`.neq` هنا
      // كانت هتستبعد الـnull (NULL <> 'held' مش true)، فتخلّي الجولة شبه فاضية.
      .or("row_state.is.null,row_state.eq.ready")
      .eq("format", "mcq")
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{ data: { subject: string }[] | null; error: unknown }>
  );
  const counts = new Map<string, number>();
  for (const row of data) {
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);
}
