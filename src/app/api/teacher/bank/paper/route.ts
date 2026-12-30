import { buildVariantSet } from "@/lib/paper-variants";
import { contentLanguageOf } from "@/lib/student-track";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import {
  hiddenSourceBooks,
  inList,
  regularStudentSourceFilter,
  studentSourceGate,
} from "@/lib/source-books";
import {
  resolveLockedTeacherSubject,
  resolvePartialSelection,
  subjectLockError,
} from "@/lib/teacher-subject-lock";
import {
  cleanPartialLabel,
  parseTeacherBankScope,
  subjectRequestAllowed,
  type TeacherBankScope,
} from "@/lib/teacher-bank-core";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import {
  filterVerifiedForGenerator,
  type GeneratorRow,
  type GeneratorScope,
} from "@/lib/exam-generator-core";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import {
  isPrintable,
  selectPaper,
  type BankQuestion,
  type PaperRequest,
} from "@/lib/question-bank-paper";
import { buildExplanation } from "@/lib/explanation-core";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  // المادة اختيارية: بتتقرا من حساب المدرس، وطلب مادة تانية 403.
  subject: z.string().trim().max(100).optional(),
  // جزئيات مختارة من القايمة النظيفة (اختيار متعدد ودمج).
  partial_ids: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  // نص حر: المدرس بيكتب عاوز الاختبار على إيه بالظبط، وبيتطابق
  // مع جزئيات مادته بس وبيتعرض فهمه قبل البناء وبعده.
  free_text: z.string().trim().max(500).nullable().optional(),
  // توافق قديم بس: مفتاح خام/كتاب من عميل قديم، وبيتحقق جوه
  // مادة المدرس ونطاقه بالاستعلام نفسه. الواجهة ما بتبعتهمش.
  lesson_key: z.string().trim().max(200).nullable().optional(),
  source_book: z.string().trim().max(200).nullable().optional(),
  format: z.string().trim().max(40).nullable().optional(),
  count: z.number().int().min(1).max(60),
  total_marks: z.number().min(1).max(200),
  allow_figures: z.boolean().optional(),
  // مستوى الصعوبة اللي المدرس اختاره؛ غيابه = الكل بلا حصص نطاق.
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).nullable().optional(),
  official_only: z.boolean().optional(),
  variants: z.number().int().min(1).max(4).optional(),
  // وضع مولّد الامتحانات: مادة المدرس من جلسته، وبوابة تحقق قبل العرض.
  generator_mode: z.boolean().optional(),
  grade: z.number().int().min(1).max(3).nullable().optional(),
  system: z.enum(["general", "baccalaureate"]).nullable().optional(),
  track: z.string().trim().max(80).nullable().optional(),
  // أداة تطوير بس: تطبع صفوفًا بعينها بدل الاختيار العشوائي، عشان يتحقق
  // إصلاح على ورقة حقيقية من غير ما يبني عشر ورقات لحد ما الصف يطلع.
  // البوابة على البيئة مش على البارامتر: لازم NAZEMLY_DEV_PAPER_IDS=1
  // والبيئة مش production، وإلا الحقل بيتجاهل تمامًا.
  ids: z.array(z.string().trim().min(1).max(200)).max(60).optional(),
});

/**
 * شرح سؤال الورقة المضمون لورقة الإجابة فقط: من شرح البنك لو
 * كافٍ ومطابق، وإلا بديل صادق. نموذج اتغيّرت أرقامه ما ياخدش شرح
 * الأصل (أرقامه بقت غلط عليه) — بيتبني من إجابة النموذج نفسه.
 */
function paperExplanation(
  row: BankQuestion,
  variant?: { changed: boolean; answer: string | null; correctIndex: number | null }
): string {
  const options = (Array.isArray(row.options) ? row.options : []).map((option) => String(option ?? ""));
  if (variant?.changed) {
    return buildExplanation({
      explanation: null,
      modelAnswer: variant.answer,
      options,
      correctIndex: variant.correctIndex,
      topic: row.topic,
      subject: row.subject,
      format: row.format,
    }).text;
  }
  return buildExplanation({
    explanation: row.explanation,
    modelAnswer: row.model_answer,
    options,
    correctIndex: row.correct_index,
    topic: row.topic,
    subject: row.subject,
    format: row.format,
  }).text;
}

/**
 * ورقة من بنك الأسئلة — ومولّد الامتحانات — مقفولين على مادة
 * المدرس بس (قاعدة إسلام: «مدرس اختار مادة مفيش غير المادة دي
 * بس جوه»)، في نطاق صف/نظام/شعبة واحد وبلغة المادة، وبجزئيات
 * منهجية نظيفة اختيارها متعدد ومدمج أو بنص حر بيتطابق مع جزئيات
 * مادته فقط.
 *
 * مفيش موديل في المسار ده خالص: اختيار وترتيب وحساب درجات. ولو البنك مش
 * كفاية، الرد بيقول النقص بالنص بدل ما يكمّل بتوليد — لأن ده قرار المالك:
 * ورقة ناقصة أهون من ورقة فيها سؤال متألّف.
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
  const requestedScope = parseTeacherBankScope({
    grade: input.grade,
    system: input.system,
    track: input.track,
  });
  if (!requestedScope) {
    return Response.json({ error: "الصف أو النظام أو الشعبة مش مظبوطين." }, { status: 400 });
  }
  const resolved = await resolvePartialSelection(admin, {
    subject,
    scope: requestedScope,
    generatorMode: input.generator_mode === true,
    teacherUserId: auth.userId,
    partialIds: input.partial_ids,
    freeText: input.free_text,
  });
  if (!resolved.ok) return resolved.response;
  const scope = resolved.selection.scope;
  const lessonKeys = [
    ...new Set([
      ...resolved.selection.lessonKeys,
      ...(input.lesson_key?.trim() ? [input.lesson_key.trim()] : []),
    ]),
  ];
  const topics = resolved.selection.topics;
  const generatorScope = input.generator_mode
    ? resolveGeneratorScope(subject, scope, lessonKeys, input.source_book ?? null, topics)
    : null;

  // الورقة لازم تشوف البنك كله، مش أول 500 صف. الاستعلام القديم كان بيقرا
  // شريحة مقطوعة ومرتبة عشوائيًا، فورقة فيها 457 سؤال بإجابة كانت بتطلع
  // ناقصة 9 من 10. بنقرا صفحة صفحة لحد الآخر، وبنستبعد من السيرفر الصفوف
  // اللي مش هتتطبع أصلًا (من غير إجابة).
  // البوابة: متغير بيئة + مش production. البارامتر لوحده مش كفاية.
  const devIds =
    process.env.NAZEMLY_DEV_PAPER_IDS === "1" && process.env.NODE_ENV !== "production" && input.ids?.length
      ? input.ids
      : null;

  let rows: BankQuestion[];
  try {
    if (devIds) {
      const { data: pickedRows, error: pickedError } = await admin
        .from("question_bank")
        .select(POOL_COLUMNS + ", bank_row_id")
        .in("bank_row_id", devIds);
      if (pickedError) throw pickedError;
      const byKey = new Map(
        ((pickedRows ?? []) as unknown as (BankQuestion & { bank_row_id: string })[]).map((row) => [
          row.bank_row_id,
          row,
        ])
      );
      rows = devIds
        .map((id) => byKey.get(id))
        .filter((row): row is BankQuestion & { bank_row_id: string } => Boolean(row))
        .filter((row) => subjectRequestAllowed(subject, row.subject));
      if (rows.length === 0) {
        return Response.json({ error: "مفيش صف بالمعرّفات دي." }, { status: 404 });
      }
    } else {
      rows = await readPool(admin, {
        subject,
        language: await subjectLanguageOf(admin, subject),
        lessonKeys,
        topics,
        sourceBook: input.source_book ?? null,
        format: input.format ?? null,
        officialOnly: input.official_only ?? false,
        teacherId: auth.userId,
        generatorScope,
        scope,
      });
    }
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
  }

  // بوابة تحقق المولّد قبل ما أي سؤال يوصل عين المدرس: المرفوض
  // بيخرج وبيتستبدل من البركة، وسببه بيتسجل في skipped.
  let generatorRejected: { id: string; reason: string }[] = [];
  if (generatorScope) {
    const gate = await studentSourceGate(admin);
    const filtered = filterVerifiedForGenerator(rows as GeneratorRow[], generatorScope, gate);
    rows = filtered.verified;
    generatorRejected = filtered.rejected;
  }

  // النص المقروء (القطع) بيتقرأ مرة واحدة لكل ورقة. الصف اللي بيشاور على قطعة
  // مش موجودة مايتطبعش خالص: سؤال لغة من غير قطعه مش سؤال، وطبعه بيعلم الطالب
  // إنه يخمّن.
  const passageIds = [...new Set(rows.map((row) => row.passage_id).filter((id): id is string => Boolean(id)))];
  const passageText = new Map<string, string>();
  if (passageIds.length > 0) {
    const { data: passages, error: passageError } = await admin
      .from("passages")
      .select("id, text")
      .in("id", passageIds);
    if (passageError) {
      return Response.json({ error: "مقدرناش نقرا القطع دلوقتي. جرّب تاني." }, { status: 500 });
    }
    for (const passage of (passages ?? []) as { id: string; text: string }[]) {
      passageText.set(passage.id, passage.text);
    }
  }
  const droppedForPassage: { id: string; reason: string }[] = [];
  rows = rows.filter((row) => {
    if (!row.passage_id) return true;
    if (passageText.has(row.passage_id)) return true;
    droppedForPassage.push({ id: row.id, reason: "القطعة اللي السؤال بيشاور عليها مش موجودة" });
    return false;
  });

  const paperRequest: PaperRequest = {
    subject,
    lessonKeys,
    topics,
    format: input.format ?? null,
    count: input.count,
    totalMarks: input.total_marks,
    // نفس افتراضي الواجهة: طلب من غير الحقل بياخد الأشكال، وإلا ورقة واحدة
    // بتطلع بأرقام مختلفة على حسب مين بعت الطلب.
    allowFigures: input.allow_figures ?? true,
    officialOnly: input.official_only ?? false,
    teacherId: auth.userId,
    difficulty: input.difficulty ?? null,
  };

  // الترتيب اللي جاي من قاعدة البيانات ثابت (بالـ id)، والاختيار بيمشي عليه
  // من الأول: يعني كل ورقة فيزياء من 20 سؤال كانت نفس الـ20 صف بالظبط، وأي
  // صف في آخر البنك عمره ما بيوصل لورقة. بنخلط قبل الاختيار عشان كل بناء
  // ورقة ياخد عيّنة مختلفة، والخلط بيحصل قبل التجميع فمجموعة القطعة بتفضل
  // ورا بعضها.
  const shuffled = (() => {
    const copy = [...rows];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  })();
  const result = selectPaper(shuffled, paperRequest);

  // الأشكال مقصوصة من صفحة المصدر ومخزّنة في bucket خاص: بنعمل روابط موقّعة
  // قصيرة العمر وقت بناء الورقة، مش روابط عامة دائمة.
  const paths = new Set<string>();
  for (const row of result.questions) {
    const figures = Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : [];
    for (const figure of figures) {
      if (figure?.path) paths.add(figure.path);
    }
  }
  const signed = new Map<string, string>();
  if (paths.size > 0) {
    const { data: urls } = await admin.storage
      .from("question-figures")
      .createSignedUrls([...paths], 3600);
    const storageBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1`;
    for (const item of urls ?? []) {
      // supabase-js بيرجّع signedURL (بحروف كبيرة) ومسار نسبي، مش رابط كامل.
      const raw = (item as { signedURL?: string; signedUrl?: string }).signedURL ?? item.signedUrl;
      if (item.path && raw) {
        signed.set(item.path, raw.startsWith("http") ? raw : `${storageBase}${raw}`);
      }
    }
  }
  const figuresOf = (row: BankQuestion) => {
    const figures = Array.isArray(row.figures) ? (row.figures as { path?: string; page?: number; w?: number; h?: number }[]) : [];
    return figures
      .map((figure) => ({
        url: figure.path ? signed.get(figure.path) ?? null : null,
        page: figure.page ?? null,
        w: figure.w ?? null,
        h: figure.h ?? null,
      }))
      .filter((figure) => figure.url);
  };

  // النماذج: بتبدأ من نفس الورقة اللي اتبنت، وكل صف بيتغيّر من مواصفة أرقام
  // متحققة. الصفوف اللي ملهاش مواصفة بتفضل زي ما هي، والورقة بتقول السبب.
  // كام سؤال في المادة مستني شكل: بيتعد لوحده عشان يبان في الورقة كرقم.
  let figureWaitingQuery = admin
    .from("question_bank")
    .select("id", { count: "exact", head: true })
    .eq("subject", subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .not("model_answer", "is", null)
    .eq("needs_figure", true)
    .is("figures", null)
    .or(
      generatorScope
        ? `language.eq.${contentLanguageOf(subject)}`
        : `language.is.null,language.eq.${contentLanguageOf(subject)}`
    );
  for (const filter of gradeScopeOrFilters(scope)) figureWaitingQuery = figureWaitingQuery.or(filter);
  if (lessonKeys.length > 0 && topics.length === 0)
    figureWaitingQuery = figureWaitingQuery.in("lesson_key", lessonKeys);
  if (topics.length > 0 && topics.length <= 50)
    figureWaitingQuery = figureWaitingQuery.in("topic", topics);
  const { count: figureWaitingRaw } = await figureWaitingQuery;
  const figureWaiting = figureWaitingRaw ?? 0;

  // تجميع القطعة: القطعة بتتطبع مرة واحدة فوق مجموعتها، فلازم أسئلتها تبقى
  // ورا بعضها في الورقة. الترتيب مستقر: أول ظهور للقطعة بيحدد مكان المجموعة،
  // والسؤال المستقل بيفضل في مكانه. من غير ده سؤالين لنفس القطعة بيطلعوا
  // متفرقين والقطعة بتتطبع فوق أول واحد بس، فيبقى التاني بلا نص.
  const orderedQuestions = (() => {
    const out: typeof result.questions = [];
    const placed = new Set<string>();
    for (const row of result.questions) {
      const pid = (row as unknown as { passage_id?: string | null }).passage_id ?? null;
      if (!pid) {
        out.push(row);
        continue;
      }
      if (placed.has(pid)) continue;
      placed.add(pid);
      for (const other of result.questions) {
        const opid = (other as unknown as { passage_id?: string | null }).passage_id ?? null;
        if (opid === pid) out.push(other);
      }
    }
    return out;
  })();

  const variantSets = buildVariantSet(
    orderedQuestions.map((row) => ({
      id: row.id,
      question: row.question,
      answer: row.model_answer,
      options: row.options,
      correctIndex: row.correct_index,
      spec: (row as unknown as { numeric_spec?: never }).numeric_spec ?? null,
    })),
    input.variants ?? 1
  ).map((set) => ({
    index: set.index,
    label: set.label,
    factor: set.factor,
    changedCount: set.changedCount,
    unchanged: set.unchanged,
    questions: set.rows.map((variantRow, i) => {
      const original = orderedQuestions[i];
      return {
        id: variantRow.id,
        question: variantRow.text,
        answer: variantRow.answer,
        explanation: original ? paperExplanation(original, variantRow) : "",
        correctIndex: variantRow.correctIndex,
        marks: original?.marks ?? 1,
        format: original?.format ?? "mcq",
        answer_status: original?.answer_status ?? "missing",
        check_status: (original as unknown as { check_status?: string | null })?.check_status ?? null,
        source: sourceToken(original?.source),
        source_page: null,
        options: original?.options ?? [],
        figures: figuresOf(original),
        passage: original?.passage_id ? passageText.get(original.passage_id) ?? null : null,
        passage_id: original?.passage_id ?? null,
        changed: variantRow.changed,
        reason: variantRow.reason ?? null,
      };
    }),
  }));

  return Response.json(
    {
      ok: true,
      subject,
      scope,
      partial_labels: resolved.selection.labels,
      understanding: resolved.selection.understanding,
      variants: variantSets,
      questions: orderedQuestions.map((row) => ({
        id: row.id,
        question: row.question,
        stem_latex: (row as unknown as { stem_latex?: string | null }).stem_latex ?? null,
        options_latex: (row as unknown as { options_latex?: unknown }).options_latex ?? null,
        parts: (row as unknown as { parts?: unknown }).parts ?? null,
        options: row.options,
        correct_index: row.correct_index,
        answer: row.model_answer,
        explanation: paperExplanation(row),
        // الأحرف المقبولة في صف اختياراته متطابقة نصًا: المدرس اللي بيصحح
        // بإيده لازم يشوفها كلها، وإلا بيعلم إجابة صح على إنها غلط.
        accepted_indices: (row as unknown as { accepted_indices?: number[] | null }).accepted_indices ?? null,
        marks: row.marks ?? 1,
        format: row.format,
        partial_label: cleanPartialLabel(row.lesson_key, row.topic),
        has_figure: row.has_figure,
        figures: figuresOf(row),
        passage: row.passage_id ? passageText.get(row.passage_id) ?? null : null,
        passage_id: row.passage_id ?? null,
        answer_status: row.answer_status,
        // نوع المصدر لوسم الإجابة بس؛ اسمه ورابطه وصفحته ما بيطلعوش.
        source: sourceToken(row.source),
        source_url: null,
        source_page: null,
      })),
      count: result.count,
      // خلط الورقة الفعلي (صور/مستوى) محسوب من اللي اتختار، عشان
      // المدرس يشوف النسبة الحقيقية لو الصور في الجزئية أقل من ٢٥٪.
      mix: result.mix,
      skipped: [
        ...generatorRejected.slice(0, 100),
        ...droppedForPassage,
        ...(figureWaiting > 0
          ? [{ id: "needs_figure", reason: `${figureWaiting} سؤال مستني شكل ومش داخل الورقة` }]
          : []),
        ...result.skipped,
      ],
      generator_rejected_count: generatorRejected.length,
      total_marks: result.totalMarks,
      shortfall: result.shortfall,
    },
    { status: 200 }
  );
}

/** الصفوف اللي الورقة ممكن تختار منها، بنفس شروط الطباعة. */
const POOL_COLUMNS =
  "id, subject, grade, system, track, source_book, key_multi, lesson_key, topic, stage, level, format, question, options, correct_index, accepted_indices, model_answer, explanation, marks, has_figure, figures, numeric_spec, answer_status, source, updated_by, source_url, source_page, language, check_status, passage_id, needs_figure, stem_latex, options_latex, parts, answer_confirmed, row_state, carries_question";
// عمود difficulty بييجي مع هجرة 074؛ قبل تطبيقها القراءة بيه بتفشل
// فبركة الورقة بترجع للأعمدة القديمة والمستوى من level لو حرفي.
const POOL_COLUMNS_WITH_DIFFICULTY = POOL_COLUMNS + ", difficulty";

/** لغة المادة المطلوبة، والافتراضي عربي. */
async function subjectLanguageOf(
  _admin: ReturnType<typeof createAdminClient>,
  subject: string
): Promise<string> {
  return contentLanguageOf(subject);
}

/** نطاق المولّد من مادة المدرس المقفولة واختياراته في النطاق. */
function resolveGeneratorScope(
  subject: string,
  scope: TeacherBankScope,
  lessonKeys: string[],
  sourceBook: string | null,
  topics: string[] = []
): GeneratorScope {
  return {
    subject,
    language: contentLanguageOf(subject),
    grade: scope.grade,
    system: scope.system,
    track: scope.track,
    lessonKey: null,
    lessonKeys,
    selectionTopics: topics,
    selectionLessonKeys: lessonKeys,
    sourceBook,
  };
}

/** نوع المصدر لوسم الإجابة بس، من غير اسمه. */
function sourceToken(source: string | null | undefined): string {
  if (source === "teacher_entry") return "teacher_entry";
  if (source && /وزار|moe\.gov|ministry/i.test(source)) return "ministry";
  return "published";
}

async function readPool(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    subject: string;
    language?: string | null;
    lessonKeys?: string[];
    topics?: string[];
    sourceBook?: string | null;
    format?: string | null;
    officialOnly?: boolean;
    teacherId?: string | null;
    generatorScope?: GeneratorScope | null;
    scope: TeacherBankScope;
  }
): Promise<BankQuestion[]> {
  if ((opts.topics?.length ?? 0) > 50) {
    const chunks: BankQuestion[] = [];
    for (let i = 0; i < (opts.topics?.length ?? 0); i += 50) {
      chunks.push(
        ...(await readPool(admin, {
          ...opts,
          topics: opts.topics?.slice(i, i + 50),
          lessonKeys: i === 0 ? opts.lessonKeys : [],
        }))
      );
    }
    return chunks;
  }
  const PAGE = 500;
  const MAX_ROWS = 5000;
  const hidden = await hiddenSourceBooks(admin);
  const sourceGate = opts.generatorScope ? await studentSourceGate(admin) : null;
  let rows: BankQuestion[] = [];
  let withDifficulty = true;
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    let page = admin
      .from("question_bank")
      .select(withDifficulty ? POOL_COLUMNS_WITH_DIFFICULTY : POOL_COLUMNS)
      .eq("subject", opts.subject)
      .or(
        opts.officialOnly
          ? "answer_status.eq.official"
          : opts.generatorScope
            ? "answer_status.in.(official,derived,published_third_party)"
          : `answer_status.in.(official,derived,published_third_party),and(answer_status.eq.held,source.eq.teacher_entry,updated_by.eq.teacher:${opts.teacherId ?? ""})`
      )
      // السؤال بأجزاء بيحمل إجابته في الأجزاء، وحقل الإجابة الواحدة بتاعه
      // فاضي بالتصميم — فالشرط القديم كان بيستبعده قبل ما الاختيار يشوفه خالص.
      .or("model_answer.not.is.null,parts.not.is.null")
      // الصف اللي محتاج شكل و**شكله مرفوع** بيدخل الورقة وبيتطبع
      // بشكله المقصوص — ده شرط نسبة الـ٢٥٪ صور (قرار إسلام 28 ديسمبر
      // 2026). اللي محتاج شكل ومفيش شكل مرفوع هو اللي بره، وبيتعد
      // لوحده في skipped عشان يبان كام سؤال مستني الشكل. قبل كده
      // الشرط كان بيستبعد كل needs_figure حتى المرفوع شكله، فأسئلة
      // الصور الحقيقية عمرها ما وصلت ورقة مدرس.
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      // الشكل المرفوع نفسه في محل شك (حبر ممسوح أو ملف اتكتب عليه): الصف كله
      // بره الورقة لحد ما الشكل يتقطع تاني ويتثبت. ده مش «مستني شكل» — ده
      // «شكل موجود ومش موثوق»، وعشان كده عمود منفصل.
      .eq("figure_quarantined", false)
      // خمسة صفوف المفتاح المطبوع فيها أكتر من إجابة واحدة (All / B-C): مش
      // سؤال اختيار واحد، فمش بيدخل ورقة لحد ما حد يبص عليه.
      .not("key_multi", "is", true)
      // المرفوض بره الورقة نهائيًا: الكتاب نفسه كسر السؤال ده، مش مستني حد.
      .or("row_state.is.null,row_state.neq.rejected")
      // التكرار: الجيل بياخد النسخة المفضّلة بس، والنسخة التانية تفضل في السجل.
      .or("preferred.is.null,preferred.eq.true")
      .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null")
      // لغة الورقة = لغة المادة: البنك فيه كمان الطبعات الإنجليزية لنفس
      // الامتحانات، وسؤال إنجليزي في ورقة عربية بيبان للمدرس كأنه غلط. الصفوف
      // القديمة مالهاش لغة مسجّلة (null) فبتفضل داخلة. الفلتر ده كان مثبّت على
      // "ar" فكان بيصفّر أي مادة إنجليزي أو فرنسي بالكامل.
      .or(
        opts.generatorScope
          ? `language.eq.${opts.language ?? "ar"}`
          : `language.is.null,language.eq.${opts.language ?? "ar"}`
      )
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    // نطاق صف/نظام/شعبة واحد دايمًا، في الورقة والمولّد على السواء:
    // مفيش بركة بتخلط صفًا بصف أو نظامًا بنظام أو شعبة بشعبة.
    for (const filter of gradeScopeOrFilters(opts.scope)) page = page.or(filter);
    if (opts.generatorScope && sourceGate) {
      page = page.or(regularStudentSourceFilter(sourceGate));
    }
    if (
      (opts.lessonKeys && opts.lessonKeys.length > 0) ||
      (opts.topics && opts.topics.length > 0)
    ) {
      const clauses = [
        ...(opts.lessonKeys?.length
          ? [`lesson_key.in.${inList(opts.lessonKeys)}`]
          : []),
        ...(opts.topics?.length ? [`topic.in.${inList(opts.topics)}`] : []),
      ];
      page = page.or(clauses.join(","));
    }
    if (opts.sourceBook) page = page.eq("source_book", opts.sourceBook);
    if (opts.format) page = page.eq("format", opts.format);
    let { data, error } = await page;
    if (error && withDifficulty && from === 0) {
      // هجرة 074 لسه ما اتطبقتش: نفس الصفحة من غير عمود الصعوبة.
      withDifficulty = false;
      from -= PAGE;
      continue;
    }
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as BankQuestion[];
    rows = rows.concat(batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

/**
 * العدّاد اللي المدرس بيشوفه جنب «عدد الأسئلة».
 *
 * رقمين مختلفين عن قصد: المتاح للطبع النهاردة، واللي مستني شكل. رقم واحد
 * بيهم كان بيبان كأنه تناقض مع رقم شاشة المكتبة، والفرق بينهم طابور شغل
 * حقيقي — عشان كده بيتقال بالنص بدل ما يتخبّى.
 */
export async function GET(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }
  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }
  const url = new URL(request.url);
  const legacyLessonKey = (url.searchParams.get("lesson_key") ?? "").trim() || null;
  const format = (url.searchParams.get("format") ?? "").trim() || null;
  const sourceBook = (url.searchParams.get("source_book") ?? "").trim() || null;
  const officialOnly = url.searchParams.get("official_only") === "1";
  // نفس الخيار اللي الورقة بتتبني بيه: العدّاد لازم يعدّ بالحكم اللي الورقة
  // هتتطبع بيه. كان بيعدّ دايمًا والأشكال مقفولة، فلما الافتراضي بقى مفتوح
  // الرقم اللي المدرس بيقراه بقى أصغر من اللي الورقة بتعمله.
  const allowFigures = url.searchParams.get("allow_figures") === "1";
  const admin = createAdminClient();
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const lockError = subjectLockError(lockedSubject, url.searchParams.get("subject"));
  if (lockError) return lockError;
  const subject = lockedSubject as string;
  const generatorMode = url.searchParams.get("generator_mode") === "1";
  const requestedScope = parseTeacherBankScope({
    grade: url.searchParams.get("grade"),
    system: url.searchParams.get("system"),
    track: url.searchParams.get("track"),
  });
  if (!requestedScope) {
    return Response.json({ error: "الصف أو النظام أو الشعبة مش مظبوطين." }, { status: 400 });
  }
  const resolved = await resolvePartialSelection(admin, {
    subject,
    scope: requestedScope,
    generatorMode,
    teacherUserId: auth.userId,
    partialIds: (url.searchParams.get("partial_ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 40),
    freeText: url.searchParams.get("free_text"),
  });
  if (!resolved.ok) return resolved.response;
  const scope = resolved.selection.scope;
  const lessonKeys = [
    ...new Set([
      ...resolved.selection.lessonKeys,
      ...(legacyLessonKey ? [legacyLessonKey] : []),
    ]),
  ];
  const topics = resolved.selection.topics;
  const generatorScope = generatorMode
    ? resolveGeneratorScope(subject, scope, lessonKeys, sourceBook, topics)
    : null;
  let rows: BankQuestion[];
  try {
    rows = await readPool(admin, {
      subject,
      language: await subjectLanguageOf(admin, subject),
      lessonKeys,
      topics,
      sourceBook,
      format,
      officialOnly,
      teacherId: auth.userId,
      generatorScope,
      scope,
    });
    if (generatorScope) {
      const gate = await studentSourceGate(admin);
      rows = filterVerifiedForGenerator(rows as GeneratorRow[], generatorScope, gate).verified;
    }
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
  }
  // الأرقام دي لازم تجمع: المتاح + المستني (رموز/اختيارات/شكل) = إجمالي البنك
  // للمادة. أول نسخة كانت بتعدّ «المستني شكل» باستعلام تاني بشروط مختلفة،
  // فالمجموع طلع أكبر من إجمالي البركة — رقم صح لوحده وغلط جنب غيره.
  let printable = 0;
  let printableWithFigures = 0;
  let blockedSymbols = 0;
  let blockedLatex = 0;
  let blockedOptions = 0;
  let blockedFigureText = 0;
  let blockedOther = 0;
  for (const row of rows) {
    const verdict = isPrintable(row, allowFigures, auth.userId);
    // نفس الصف بيتحسب بالحكمين: اللي بيطبع دلوقتي، واللي بيطبع لو الأشكال مفتوحة.
    // الحقل ده كان بياخد نفس قيمة printable، يعني اسم بيوعد برقم مش موجود.
    if ((allowFigures ? verdict : isPrintable(row, true, auth.userId)).ok) printableWithFigures += 1;
    if (verdict.ok) {
      printable += 1;
      continue;
    }
    const reason = verdict.reason ?? "";
    // صفوف النسخة الرياضية الناقصة شغل تاني خالص: مش رموز مستنية تتكتب،
    // دي نسخة اتكتبت وضيّعت كلام وبتتعاد. لو اتلمّت مع الرموز، اللي بيقرا
    // «153 مستني رموز» هيفضل يكتب رموز في 81 صف مش محتاجها.
    if (reason.includes("النسخة الرياضية")) blockedLatex += 1;
    else if (reason.startsWith("الاختيار رقم")) blockedSymbols += 1;
    else if (reason.includes("اختيارات ناقصة")) blockedOptions += 1;
    else if (reason.includes("شكل")) blockedFigureText += 1;
    else blockedOther += 1;
  }
  const blocked = blockedSymbols + blockedLatex + blockedOptions + blockedFigureText + blockedOther;

  const subjectLanguage = await subjectLanguageOf(admin, subject);
  // الصفوف اللي محتاجة شكل بره البركة فوق بالتصميم، فبتتعد باستعلام بشروط
  // البركة نفسها + needs_figure=true، عشان المجموع يبقى مقفول.
  let figureQuery = admin
    .from("question_bank")
    .select("id", { count: "exact", head: true })
    .eq("subject", subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .or("model_answer.not.is.null,parts.not.is.null")
    .eq("needs_figure", true)
    // المستني بجد هو اللي شكله مش مرفوع؛ المرفوع شكله بقى داخل
    // البركة وبيتطبع، فعدّه «مستني» كان هيكذب على المدرس.
    .is("figures", null)
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or(
      generatorMode
        ? `language.eq.${subjectLanguage}`
        : `language.is.null,language.eq.${subjectLanguage}`
    );
  for (const filter of gradeScopeOrFilters(scope)) figureQuery = figureQuery.or(filter);
  if (lessonKeys.length > 0 && topics.length === 0)
    figureQuery = figureQuery.in("lesson_key", lessonKeys);
  if (topics.length > 0 && topics.length <= 50)
    figureQuery = figureQuery.in("topic", topics);
  if (sourceBook) figureQuery = figureQuery.eq("source_book", sourceBook);
  if (format) figureQuery = figureQuery.eq("format", format);
  if (officialOnly) figureQuery = figureQuery.eq("answer_status", "official");
  const { count: figureWaitingRaw } = await figureQuery;
  const figureWaiting = figureWaitingRaw ?? 0;

  return Response.json({
    ok: true,
    subject,
    scope,
    partial_labels: resolved.selection.labels,
    understanding: resolved.selection.understanding,
    pool: rows.length,
    printable,
    printable_with_figures: printableWithFigures,
    figure_waiting: figureWaiting,
    blocked,
    blocked_symbols: blockedSymbols,
    blocked_latex: blockedLatex,
    blocked_options: blockedOptions,
    blocked_figure_text: blockedFigureText,
    blocked_other: blockedOther,
    total_in_bank: printable + blocked + figureWaiting,
  });
}
