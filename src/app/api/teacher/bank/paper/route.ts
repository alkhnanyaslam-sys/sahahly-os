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
import { canonicalSubject } from "@/config/subjects";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import {
  filterVerifiedForGenerator,
  type GeneratorRow,
  type GeneratorScope,
} from "@/lib/exam-generator-core";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { fetchTeacherPaperLessons } from "@/lib/teacher-paper-lessons-server";
import {
  isPrintable,
  selectPaper,
  type BankQuestion,
  type PaperRequest,
} from "@/lib/question-bank-paper";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(100),
  lesson_key: z.string().trim().max(200).nullable().optional(),
  // الكتاب اللي الدرس منه: كتابين بيشاركوا نفس المفتاح (refbio-2027:CT1)،
  // والفلتر بالمفتاح لوحده كان بيجيب أسئلة الكتاب التاني في ورقة المدرس.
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
  // جزئيات مختارة للدمج من القائمة النظيفة أو من فهم النص الحر.
  selections: z
    .array(
      z.object({
        id: z.string().trim().max(200).optional(),
        label: z.string().trim().min(1).max(120),
        topics: z.array(z.string().trim().min(1).max(200)).max(500).default([]),
        lesson_keys: z.array(z.string().trim().min(1).max(200)).max(500).default([]),
      })
    )
    .max(20)
    .optional(),
  // أداة تطوير بس: تطبع صفوفًا بعينها بدل الاختيار العشوائي، عشان يتحقق
  // إصلاح على ورقة حقيقية من غير ما يبني عشر ورقات لحد ما الصف يطلع.
  // البوابة على البيئة مش على البارامتر: لازم NAZEMLY_DEV_PAPER_IDS=1
  // والبيئة مش production، وإلا الحقل بيتجاهل تمامًا.
  ids: z.array(z.string().trim().min(1).max(200)).max(60).optional(),
});

/**
 * ورقة من بنك الأسئلة.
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
  // قفل المادة دايمًا، مش وضع مولّد بس (قرار إسلام 29 ديسمبر 2026):
  // «اعمل ورقة أسئلة» والمولّد الاتنين على مادة المدرس المختارة فقط،
  // وأي طلب لمادة تانية بيترفض 403 حتى لو الواجهة اتعدلت.
  const generatorScope = await resolveGeneratorScope(
    admin,
    auth.teacherId ?? auth.userId,
    input
  );
  if (!generatorScope) {
    return Response.json(
      { error: "مادة المدرس مش مسجلة في حسابك، فالورقة مقفولة لحد ما تتسجل." },
      { status: 403 }
    );
  }
  if (canonicalSubject(input.subject) !== generatorScope.subject) {
    return Response.json(
      { error: `الورقة بتشتغل على مادتك بس (${generatorScope.subject})، مش ${input.subject}.` },
      { status: 403 }
    );
  }

  // اختيار بالمعرف يتوّسع من قائمة الجزئيات النظيفة نفسها، فلا يحتاج
  // العميل يبعت مئات الموضوعات الخام لباب شامل.
  if ((input.selections ?? []).some((item) => item.id)) {
    try {
      const lessons = await fetchTeacherPaperLessons(admin, generatorScope);
      const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
      // باب كامل من فهم النص: معرفه «باب X» ويشمل كل جزئيات الباب.
      const expand = (id: string) => {
        const direct = byId.get(id);
        if (direct) return [direct];
        if (id.startsWith("باب ")) {
          const chapter = id.slice(4);
          return lessons.filter(
            (lesson) =>
              lesson.label.split(" — ")[0]?.trim() &&
              lesson.id.startsWith(chapter + " ") || lesson.id === `شامل ${chapter}`
          );
        }
        return [];
      };
      const expanded = (input.selections ?? []).flatMap((item) =>
        item.id ? expand(item.id) : []
      );
      generatorScope.selectionTopics = [
        ...new Set([
          ...(generatorScope.selectionTopics ?? []),
          ...expanded.flatMap((lesson) => lesson.topics),
        ]),
      ];
      generatorScope.selectionLessonKeys = [
        ...new Set([
          ...(generatorScope.selectionLessonKeys ?? []),
          ...expanded.flatMap((lesson) => lesson.lessonKeys),
        ]),
      ];
    } catch {
      return Response.json({ error: "مقدرناش نقرا الجزئيات دلوقتي. جرّب تاني." }, { status: 500 });
    }
  }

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
        .filter(
          (row) => canonicalSubject(String(row.subject ?? "")) === generatorScope.subject
        );
      if (rows.length === 0) {
        return Response.json({ error: "مفيش صف بالمعرّفات دي." }, { status: 404 });
      }
    } else {
      rows = await readPool(admin, {
        subject: generatorScope.subject,
        language: generatorScope.language,
        lessonKey: input.lesson_key ?? null,
        sourceBook: input.source_book ?? null,
        format: input.format ?? null,
        officialOnly: input.official_only ?? false,
        teacherId: auth.userId,
        generatorScope,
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
    subject: generatorScope.subject,
    lessonKey: input.lesson_key ?? null,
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
    .eq("subject", generatorScope.subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .not("model_answer", "is", null)
    .eq("needs_figure", true)
    .is("figures", null)
    .eq("language", generatorScope.language)
    .or(regularStudentSourceFilter(await studentSourceGate(admin)));
  for (const filter of gradeScopeOrFilters(generatorScope)) {
    figureWaitingQuery = figureWaitingQuery.or(filter);
  }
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
        correctIndex: variantRow.correctIndex,
        marks: original?.marks ?? 1,
        format: original?.format ?? "mcq",
        answer_status: original?.answer_status ?? "missing",
        check_status: (original as unknown as { check_status?: string | null })?.check_status ?? null,
        source: original?.source ?? null,
        source_page: original?.source_page ?? null,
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
      variants: variantSets,
      questions: orderedQuestions.map((row) => ({
        id: row.id,
        question: row.question,
        stem_latex: (row as unknown as { stem_latex?: string | null }).stem_latex ?? null,
        options_latex: (row as unknown as { options_latex?: unknown }).options_latex ?? null,
        parts: (row as unknown as { parts?: unknown }).parts ?? null,
        options: row.options,
        answer: row.model_answer,
        // الأحرف المقبولة في صف اختياراته متطابقة نصًا: المدرس اللي بيصحح
        // بإيده لازم يشوفها كلها، وإلا بيعلم إجابة صح على إنها غلط.
        accepted_indices: (row as unknown as { accepted_indices?: number[] | null }).accepted_indices ?? null,
        marks: row.marks ?? 1,
        format: row.format,
        lesson_key: row.lesson_key,
        has_figure: row.has_figure,
        figures: figuresOf(row),
        passage: row.passage_id ? passageText.get(row.passage_id) ?? null : null,
        passage_id: row.passage_id ?? null,
        answer_status: row.answer_status,
        source: row.source,
        source_url: row.source_url,
        source_page: row.source_page,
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
      subject: generatorScope.subject,
      selections: (input.selections ?? []).map((item) => item.label),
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

/** مادة المدرس من صفّه هو، ونطاق المولّد من اختياراته. */
async function resolveGeneratorScope(
  admin: ReturnType<typeof createAdminClient>,
  teacherId: string,
  input: {
    subject: string;
    lesson_key?: string | null;
    source_book?: string | null;
    grade?: number | null;
    system?: "general" | "baccalaureate" | null;
    track?: string | null;
    selections?: { topics: string[]; lesson_keys: string[] }[];
    selection_topics?: string[];
    selection_lesson_keys?: string[];
  }
): Promise<GeneratorScope | null> {
  const { data } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", teacherId)
    .maybeSingle();
  const subject = canonicalSubject(String(data?.subject ?? ""));
  if (!subject) return null;
  return {
    subject,
    language: contentLanguageOf(subject),
    grade: input.grade ?? 3,
    system: input.system ?? "general",
    track: input.track?.trim() ? input.track.trim() : null,
    lessonKey: input.lesson_key ?? null,
    sourceBook: input.source_book ?? null,
    selectionTopics: [
      ...new Set([
        ...(input.selection_topics ?? []),
        ...(input.selections ?? []).flatMap((item) => item.topics),
      ]),
    ],
    selectionLessonKeys: [
      ...new Set([
        ...(input.selection_lesson_keys ?? []),
        ...(input.selections ?? []).flatMap((item) => item.lesson_keys),
      ]),
    ],
  };
}

async function readPool(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    subject: string;
    language?: string | null;
    lessonKey?: string | null;
    sourceBook?: string | null;
    format?: string | null;
    officialOnly?: boolean;
    teacherId?: string | null;
    generatorScope?: GeneratorScope | null;
  }
): Promise<BankQuestion[]> {
  const selectionTopicsAll = opts.generatorScope?.selectionTopics ?? [];
  if (selectionTopicsAll.length > 50 && opts.generatorScope) {
    const chunks: BankQuestion[] = [];
    for (let i = 0; i < selectionTopicsAll.length; i += 50) {
      chunks.push(
        ...(await readPool(admin, {
          ...opts,
          generatorScope: {
            ...opts.generatorScope,
            selectionTopics: selectionTopicsAll.slice(i, i + 50),
            selectionLessonKeys: i === 0 ? opts.generatorScope.selectionLessonKeys : [],
          },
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
    if (opts.generatorScope) {
      for (const filter of gradeScopeOrFilters(opts.generatorScope)) page = page.or(filter);
      if (sourceGate) page = page.or(regularStudentSourceFilter(sourceGate));
    }
    if (opts.lessonKey) page = page.eq("lesson_key", opts.lessonKey);
    const selectionTopics = opts.generatorScope?.selectionTopics ?? [];
    const selectionKeys = opts.generatorScope?.selectionLessonKeys ?? [];
    if (selectionTopics.length > 0 || selectionKeys.length > 0) {
      const clauses = [
        ...(selectionTopics.length ? [`topic.in.${inList(selectionTopics)}`] : []),
        ...(selectionKeys.length ? [`lesson_key.in.${inList(selectionKeys)}`] : []),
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
  const subject = (url.searchParams.get("subject") ?? "").trim();
  if (subject.length < 2) {
    return Response.json({ error: "اختار المادة الأول." }, { status: 400 });
  }
  const lessonKey = (url.searchParams.get("lesson_key") ?? "").trim() || null;
  const format = (url.searchParams.get("format") ?? "").trim() || null;
  const sourceBook = (url.searchParams.get("source_book") ?? "").trim() || null;
  const officialOnly = url.searchParams.get("official_only") === "1";
  // نفس الخيار اللي الورقة بتتبني بيه: العدّاد لازم يعدّ بالحكم اللي الورقة
  // هتتطبع بيه. كان بيعدّ دايمًا والأشكال مقفولة، فلما الافتراضي بقى مفتوح
  // الرقم اللي المدرس بيقراه بقى أصغر من اللي الورقة بتعمله.
  const allowFigures = url.searchParams.get("allow_figures") === "1";
  const admin = createAdminClient();
  const gradeParam = Number(url.searchParams.get("grade") ?? "");
  const systemParam = url.searchParams.get("system");
  const parseListParam = (name: string): string[] => {
    try {
      const value = JSON.parse(url.searchParams.get(name) ?? "[]") as unknown;
      return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string").slice(0, 200)
        : [];
    } catch {
      return [];
    }
  };
  const generatorScope = await resolveGeneratorScope(admin, auth.teacherId ?? auth.userId, {
    subject,
    lesson_key: lessonKey,
    source_book: sourceBook,
    selection_topics: parseListParam("selection_topics"),
    selection_lesson_keys: parseListParam("selection_lesson_keys"),
    grade: gradeParam >= 1 && gradeParam <= 3 ? gradeParam : null,
    system: systemParam === "baccalaureate" ? "baccalaureate" : "general",
    track: url.searchParams.get("track"),
  });
  if (!generatorScope || canonicalSubject(subject) !== generatorScope.subject) {
    return Response.json({ error: "الورقة بتشتغل على مادة المدرس بس." }, { status: 403 });
  }
  const selectionIds = parseListParam("selection_ids");
  if (selectionIds.length > 0) {
    try {
      const lessons = await fetchTeacherPaperLessons(admin, generatorScope);
      const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
      const expanded = selectionIds.flatMap((id) => {
        const direct = byId.get(id);
        if (direct) return [direct];
        if (id.startsWith("باب ")) {
          const chapter = id.slice(4);
          return lessons.filter((lesson) => lesson.id.startsWith(chapter + " ") || lesson.id === `شامل ${chapter}`);
        }
        return [];
      });
      generatorScope.selectionTopics = [
        ...new Set(expanded.flatMap((lesson) => lesson.topics)),
      ];
      generatorScope.selectionLessonKeys = [
        ...new Set(expanded.flatMap((lesson) => lesson.lessonKeys)),
      ];
    } catch {
      return Response.json({ error: "مقدرناش نقرا الجزئيات دلوقتي." }, { status: 500 });
    }
  }
  let rows: BankQuestion[];
  try {
    rows = await readPool(admin, {
      subject: generatorScope.subject,
      language: generatorScope.language,
      lessonKey,
      sourceBook,
      format,
      officialOnly,
      teacherId: auth.userId,
      generatorScope,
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

  const subjectLanguage = generatorScope.language;
  // الصفوف اللي محتاجة شكل بره البركة فوق بالتصميم، فبتتعد باستعلام بشروط
  // البركة نفسها + needs_figure=true، عشان المجموع يبقى مقفول.
  let figureQuery = admin
    .from("question_bank")
    .select("id", { count: "exact", head: true })
    .eq("subject", generatorScope.subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .or("model_answer.not.is.null,parts.not.is.null")
    .eq("needs_figure", true)
    // المستني بجد هو اللي شكله مش مرفوع؛ المرفوع شكله بقى داخل
    // البركة وبيتطبع، فعدّه «مستني» كان هيكذب على المدرس.
    .is("figures", null)
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .eq("language", subjectLanguage);
  for (const filter of gradeScopeOrFilters(generatorScope)) {
    figureQuery = figureQuery.or(filter);
  }
  figureQuery = figureQuery.or(
    regularStudentSourceFilter(await studentSourceGate(admin))
  );
  if (lessonKey) figureQuery = figureQuery.eq("lesson_key", lessonKey);
  {
    const topics = generatorScope.selectionTopics ?? [];
    const keys = generatorScope.selectionLessonKeys ?? [];
    if ((topics.length > 0 || keys.length > 0) && topics.length <= 50) {
      figureQuery = figureQuery.or(
        [
          ...(topics.length ? [`topic.in.${inList(topics)}`] : []),
          ...(keys.length ? [`lesson_key.in.${inList(keys)}`] : []),
        ].join(",")
      );
    }
  }
  if (sourceBook) figureQuery = figureQuery.eq("source_book", sourceBook);
  if (format) figureQuery = figureQuery.eq("format", format);
  if (officialOnly) figureQuery = figureQuery.eq("answer_status", "official");
  const { count: figureWaitingRaw } = await figureQuery;
  const figureWaiting = figureWaitingRaw ?? 0;

  return Response.json({
    ok: true,
    subject: generatorScope.subject,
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
