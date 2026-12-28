import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import {
  inList,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
  type StudentSourceGate,
} from "@/lib/source-books";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import { generateQuizQuestions, QUESTION_FORMATS, type QuestionFormat } from "@/lib/gemini";
import { verifyQuizQuestions } from "@/lib/quiz-verify";
import { answerProvenance } from "@/lib/answer-provenance";
import { checkQuizGrounding } from "@/lib/quiz-grounding";
import { gateTransformedStatement } from "@/lib/exam-transform-guard";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { aiErrorCode, aiErrorMessage, logAiError } from "@/lib/ai-errors";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { harvestQuestions } from "@/lib/question-bank";
import { containsStyleGuideOverlap, styleGuideForStudent } from "@/lib/external-books";
import { PRINTABLE_ANSWER_STATUSES, questionLanguageFor, questionLanguageOrFilter } from "@/lib/student-track";
import { assertSubjectAllowed, personalizationFor, subjectGuardResponse } from "@/lib/student-personalization";
import { gradeScopeOrFilters, rowVisibleToScope } from "@/lib/question-grade-core";
import { canReadBooks } from "@/lib/books-gate";
import { passageTextsFor, passageFor } from "@/lib/passages";
import { figurePathsOf } from "@/lib/quiz-figures";
import { shuffle, shuffleOptions } from "@/lib/shuffle";
import { poolTarget, POSTGREST_PAGE_SIZE } from "@/lib/quiz-pool-core";
import {
  mixReportFor,
  normalizeBand,
  selectMix,
} from "@/lib/quiz-mix-core";
import { parallelPages } from "@/lib/perf-cache";

export const runtime = "nodejs";
// توليد الكويز من صورة بياخد ٢٠–٤٠ ثانية في الحالة العادية، وأكتر على يوم زحمة.
// ٦٠ ثانية كانت بتخلي الطالب ياخد ٥٠٤ بعد ما يستنى — نفس اللي اتصلح في مسار الرفع.
export const maxDuration = 300;

const DAILY_LIMIT = 10;

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(100),
  topic: z.string().trim().max(200).optional(),
  /** فصول/موضوعات مختارة من بنك الأسئلة؛ غيابها = المنهج بالكامل. */
  topics: z.array(z.string().trim().min(1).max(200)).max(60).optional(),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).default("medium"),
  num_questions: z.number().int().min(3).max(20),
  /** null = كويز من غير وقت. */
  time_limit_minutes: z.number().int().min(1).max(120).nullable().optional(),
  /** bank = من بنك الأسئلة (الافتراضي)، material = من ملف الطالب. */
  source: z.enum(["bank", "material"]).default("bank"),
  formats: z.array(z.enum(QUESTION_FORMATS)).min(1).optional(),
  /** لو موجود، الأسئلة تُبنى من نص الملف اللي الطالب رفعه. */
  material_id: z.string().uuid().optional(),
});

const LANGUAGE_NAMES: Record<string, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
  de: "Deutsch",
};

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني.") },
      { status: 400 }
    );
  }
  const input = parsed.data;

  // المجانية دائمة بحدودها: لا قفل بعد 7 أيام، والحدود تحت هي الحارس.

  const admin = createAdminClient();

  // إنشاء جلسة الكويز: مستوى «متفوق» بيتحفظ باسمه بعد هجرة 074؛ قبل
  // تطبيقها قيد الجلسات القديم بيرفضه، فبنعيد بـ«صعب» بدل ما الكويز
  // يفشل على الطالب — الاختيار نفسه اتعمل بمستوى متفوق على أي حال.
  const insertQuizSession = async (payload: Record<string, unknown>) => {
    const first = await admin
      .from("quiz_sessions")
      .insert(payload as never)
      .select("id")
      .single();
    if (!first.error || payload.difficulty !== "expert") return first;
    return admin
      .from("quiz_sessions")
      .insert({ ...payload, difficulty: "hard" } as never)
      .select("id")
      .single();
  };

  // بوابة الكتب: قرار 21 ديسمبر - الوزارة للكل، والكتب التجارية لحساب المالك
  // بس لحد ما BOOKS_GATE تتغيّر. الافتراضي مقفول، والغياب مش فتح.
  const bookGateOpen = canReadBooks(student.email);


  // حدود الباقة بنفس وعد صفحة الأسعار (قرار توحيد ٢٢ ديسمبر ٢٠٢٦):
  // كويزات البنك الجاهزة مجاني ٢ يوميًا ومدفوع بلا حدود، وحد ٣/١٥/٤٠
  // الشهري لكويزات المذكرات المولّدة بس. قبل كده الحد الشهري كان بيتحسب
  // على كل الجلسات فبيقفل البنك على المجاني بعد ٣ كويزات في الشهر كله.
  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }
  if (input.num_questions > plan.limits.questionsPerQuiz) {
    return Response.json(
      {
        error: `${plan.label} بتسمح بـ${plan.limits.questionsPerQuiz} سؤال في الكويز. قلّل عدد الأسئلة أو رقّي باقتك من صفحة الاشتراك.`,
      },
      { status: 422 }
    );
  }

  if (input.source === "bank") {
    if (plan.limits.bankQuizzesPerDay !== null) {
      const since = new Date();
      since.setUTCHours(0, 0, 0, 0);
      const { count, error: countError } = await admin
        .from("quiz_sessions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", student.userId)
        .eq("source", "bank")
        .gte("created_at", since.toISOString())
        .abortSignal(AbortSignal.timeout(5000));
      if (countError) {
        return Response.json({ error: "مقدرناش نتأكد من عدد الكويزات. جرّب تاني." }, { status: 500 });
      }
      if ((count ?? 0) >= plan.limits.bankQuizzesPerDay) {
        return Response.json(
          {
            error: `وصلت لحد ${plan.label}: ${plan.limits.bankQuizzesPerDay} كويز بنك في اليوم، وعملت ${count} خلاص. الحد بيتجدد بعد نص الليل UTC، أو رقّي باقتك لكويزات بنك بلا حدود.`,
          },
          { status: 429 }
        );
      }
    }
  } else {
    // توليد من المذكرات بيكلف AI: حد يومي ضد الإساءة فوق الحد الشهري.
    if (!(await allowRequest("student-quiz-generate", student.userId, 86_400, DAILY_LIMIT))) {
      return Response.json({ error: "وصلت لحد الكويزات النهاردة. جرّب بكرة." }, { status: 429 });
    }
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const { count: monthQuizzes, error: monthError } = await admin
      .from("quiz_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .or("source.is.null,source.neq.bank")
      .gte("created_at", monthStart.toISOString())
      .abortSignal(AbortSignal.timeout(5000));
    if (monthError) {
      return Response.json({ error: "مقدرناش نتأكد من عدد الكويزات. جرّب تاني." }, { status: 500 });
    }
    if ((monthQuizzes ?? 0) >= plan.limits.quizzesPerMonth) {
      return Response.json(
        {
          error: `وصلت لحد ${plan.label}: ${plan.limits.quizzesPerMonth} كويز مذكرات في الشهر، وعملت ${monthQuizzes} خلاص. الكويزات بتتجدد أول الشهر الجاي.`,
        },
        { status: 429 }
      );
    }
  }

  // ===== كويز من البنك =====
  // الطالب بياخد أسئلة موجودة فعلًا في بنكه، بنفس المادة اللي شاف عددها.
  // الحارس هنا سيرفر: مادة مش من مسار الطالب بترجع 403 مهما كان اللي اتبعت.
  if (input.source === "bank") {
    const guard = await assertSubjectAllowed(student.userId, input.subject);
    if (!guard.allowed) return subjectGuardResponse(guard);
    // لغة الأسئلة = لغة دراسة الطالب المحفوظة في ملفه، ومادة اللغة نفسها
    // بلغتها. عمود subjects.language مش بيفرّق أصلًا (كل المواد "ar")،
    // فالاعتماد عليه كان بيخلط أو يصفّر حسب المادة.
    const subjectLanguage = questionLanguageFor(input.subject, student.studyLanguage);

    // بوابة الكتب fail-closed: فشل قراءة الكتب المقفولة بيوقف التوليد بدل
    // ما يفتح البوابة على كتاب مقفول (انظر lib/source-books).
    let sourceGate: StudentSourceGate;
    try {
      sourceGate = await studentSourceGate(admin);
    } catch {
      return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
    }
    // اختيار الفصول بيتحسم قبل الاستعلام: الفلترة بالفصل جوه الاستعلام
    // نفسه قبل أي حد. قبل كده البركة كانت بتتجاب بحد 4000 بلا ترتيب
    // (PostgREST بيقطعها 1000 فعليًا) وبعدين تتفلتر بالفصل في الذاكرة،
    // ففصل عدّاده 318 في أحياء 6,900 رجع «0 سؤال جاهز» (28 ديسمبر).
    const wantedTopics = [...new Set((input.topics ?? []).map((t) => t.trim()).filter(Boolean))];
    // بُعد الصف (هجرة 062): البركة من منهج الطالب بس — أولى لا ترى
    // تالتة ولا العكس، والصف القديم grade=null لتالتة فقط.
    const gradeScope = guard.personalization.gradeScope;
    const buildPoolQuery = (select: string, head = false) => {
      let query = admin
        .from("question_bank")
        .select(select, head ? { count: "exact", head: true } : undefined)
        .eq("subject", input.subject)
        .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      // الصف اللي محتاج شكل و**مرفوع معاه شكل** بيدخل الكويز: ده السؤال كامل،
      // ومكان الشكل بيتوقّع وقت فتح الكويز (lib/quiz-figures). اللي محتاج شكل
      // ومفيش شكل مرفوع هو اللي بيتشال، وده اللي الشرط ده بيعمله.
      // قبل التعديل ده (21 ديسمبر 03:18) الشرط كان بيشيل كل صف عليه needs_figure
      // حتى لو شكله موجود، وفوقه الفلتر تحت كان بينادي isPrintable(row,false)
      // فبيشيل أي صف فيه شكل. يعني 764 صف كانوا «مش مثبتين» وهو في الحقيقة
      // مستحيلين يختاروا، والطالب عمره ما شاف سؤال فيه شكل.
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      .or("model_answer.not.is.null,parts.not.is.null")
      .not("key_multi", "is", true)
      // التكرار: الكويز بياخد النسخة المفضّلة بس، والنسخة التانية تفضل في السجل.
      .or("preferred.is.null,preferred.eq.true")
      .or(sourceGate.hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(sourceGate.hidden)}` : "source_book.not.is.null,source_book.is.null")
      // لغة دراسة الطالب هي اللي بتحكم المحاولة كلها: طالب عربي ما يجيلوش
      // سؤال فرنسي في النص، ومادة الفرنسي نفسها تفضل فرنسي.
      .or(questionLanguageOrFilter(subjectLanguage));
      // بوابة المصدر (lib/source-books): الطالب العادي بياخد الوزاري الرسمي
      // والأصلي الداخلي والمرخّص الموثّق بس — التجاري غير الموثّق بره البركة.
      if (!bookGateOpen) {
        query = query.or(regularStudentSourceFilter(sourceGate));
      }
      for (const filter of gradeScopeOrFilters(gradeScope)) {
        query = query.or(filter);
      }
      // الفصل في الاستعلام نفسه قبل أي حد: ده أصل الإصلاح.
      if (wantedTopics.length > 0) {
        query = query.in("topic", wantedTopics);
      }
      return query;
    };

    // المعرفات المطابقة كلها الأول (عمود واحد، مصفحة بترتيب ثابت عشان
    // سقف PostgREST)، وبعدين خلط عادل على البركة كلها وجلب الصفوف
    // الكاملة دفعات لحد ما يكفي القابل للعرض. مفيش حد بيقطع البركة
    // قبل الفلترة، ومفيش سؤال بيتحمّل للعميل قبل ما يبدأ.
    const { count: poolCount, error: poolCountError } = await buildPoolQuery("id", true)
      .abortSignal(AbortSignal.timeout(15000));
    if (poolCountError || typeof poolCount !== "number") {
      return Response.json({ error: "مقدرناش نقرا البنك. جرّب تاني." }, { status: 500 });
    }
    // المرشحون مصنّفين من الأول (نطاق صعوبة + صورة ولا لأ) بأعمدة
    // خفيفة، عشان ترتيب الجلب نفسه يبقى طبقي: حصص المستوى و٢٥٪ صور
    // بتتخدم من أول دفعات بدل ما الاختيار ياخد اللي طلع في أول شريحة
    // عشوائية ويقول «مفيش صور» والصور موجودة أعمق في البركة.
    // عمود difficulty بييجي مع هجرة 074؛ قبلها بنقرا level القديم لو
    // حرفيًا اسم مستوى، وغير المقيّم بيتحسب غير مقيّم بصدق.
    type Candidate = {
      id: string;
      level?: string | null;
      difficulty?: string | null;
      has_figure?: boolean | null;
      needs_figure?: boolean | null;
    };
    const fetchCandidates = async (withDifficulty: boolean): Promise<Candidate[]> => {
      const pages = Math.max(1, Math.ceil(poolCount / POSTGREST_PAGE_SIZE));
      return parallelPages<Candidate>(pages, 6, async (pageIndex) => {
        const from = pageIndex * POSTGREST_PAGE_SIZE;
        const page = await buildPoolQuery(
          "id, level, has_figure, needs_figure" + (withDifficulty ? ", difficulty" : "")
        )
          .order("id", { ascending: true })
          .range(from, from + POSTGREST_PAGE_SIZE - 1)
          .abortSignal(AbortSignal.timeout(20000));
        if (page.error || !page.data) throw new Error("quiz pool candidates page failed");
        return page.data as unknown as Candidate[];
      });
    };
    let difficultyColumn = true;
    let candidates: Candidate[];
    try {
      candidates = await fetchCandidates(true);
    } catch {
      difficultyColumn = false;
      try {
        candidates = await fetchCandidates(false);
      } catch {
        return Response.json({ error: "مقدرناش نقرا البنك. جرّب تاني." }, { status: 500 });
      }
    }
    // ترتيب الجلب: اختيار خلط تجريبي على المرشحين بحجم أكبر من الكويز
    // بيقدّم خلايا الحصص (نطاق × صورة) للأول، والباقي مخلوط وراه.
    // الصورة هنا وكيل خفيف (علامة شكل)؛ الحكم النهائي على الشكل
    // المرفوع فعلًا وقت الاختيار من الصفوف الكاملة.
    const classified = candidates.map((candidate) => ({
      id: candidate.id,
      band: normalizeBand(candidate.difficulty, candidate.level),
      hasImage: candidate.has_figure === true || candidate.needs_figure === true,
    }));
    const frontLoad = selectMix(classified, {
      count: Math.min(classified.length, Math.max(input.num_questions * 10, 400)),
      level: input.difficulty,
    }).picked;
    const frontIds = new Set(frontLoad.map((item) => item.id));
    const orderedIds = [
      ...frontLoad.map((item) => item.id),
      ...shuffle(classified.filter((item) => !frontIds.has(item.id)).map((item) => item.id)),
    ];

    type PoolRow = BankQuestion & {
      id: string;
      topic?: string | null;
      level?: string | null;
      difficulty?: string | null;
      grade?: number | null;
      system?: string | null;
      track?: string | null;
      correct_index: number | null;
      marks: number | null;
      passage_id?: string | null;
      source_book?: string | null;
    };
    const servable: { row: PoolRow; passage: { ok: true; text: string | null } }[] = [];
    const target = poolTarget(input.num_questions);
    // إزالة التكرار بمجموعة التوأم قبل الخلط، والنسخ الزيادة احتياطي.
    const dedupeServable = () => {
      const seenGroups = new Set<string>();
      const unique: PoolRow[] = [];
      const spares: PoolRow[] = [];
      for (const { row } of servable) {
        const group = row.duplicate_group ?? null;
        if (group && seenGroups.has(group)) {
          spares.push(row);
          continue;
        }
        if (group) seenGroups.add(group);
        unique.push(row);
      }
      return { unique, spares };
    };
    const classifyRow = (row: PoolRow) => ({
      row,
      band: normalizeBand(row.difficulty, row.level),
      hasImage: figurePathsOf(row.figures).length > 0,
    });
    // بنوقف الجلب لما الحصص تتحقق فعلًا من القابل للعرض، أو البركة
    // تخلص. سقف الدفعات بيحمي زمن الطلب في مادة ضخمة؛ الترتيب الطبقي
    // بيخلي الحصص تتحقق من أول دفعات عادة، ولو السقف اتلمس التقرير
    // بيقول النسبة الفعلية زي ما هي من غير تأليف.
    const MAX_BATCHES = 10;
    let batchesFetched = 0;
    for (let offset = 0; offset < orderedIds.length; offset += 200) {
      if (servable.length >= input.num_questions) {
        const { unique } = dedupeServable();
        if (unique.length >= input.num_questions) {
          const trial = selectMix(unique.map(classifyRow), {
            count: input.num_questions,
            level: input.difficulty,
          });
          if (trial.quotasMet && servable.length >= target) break;
          if (batchesFetched >= MAX_BATCHES && orderedIds.length > 2000) break;
        }
      }
      const batch = orderedIds.slice(offset, offset + 200);
      batchesFetched += 1;
      const { data: batchRows, error: batchError } = await admin
        .from("question_bank")
        .select(
          "id, topic, level, grade, system, track, format, question, options, correct_index, explanation, model_answer, marks, options_latex, figures, has_figure, answer_status, needs_figure, parts, answer_confirmed, row_state, passage_id, source_book, duplicate_group, accepted_indices, explanation_source" +
            (difficultyColumn ? ", difficulty" : "")
        )
        .in("id", batch)
        .abortSignal(AbortSignal.timeout(20000));
      if (batchError) {
        return Response.json({ error: "مقدرناش نقرا البنك. جرّب تاني." }, { status: 500 });
      }
      // نفس حكم الورقة المطبوعة: السؤال اللي المدرس مش هيقدر يطبعه مش
      // المفروض الطالب يشوفه في كويز. والسؤال بأجزاء خارج الكويز بالحكم
      // مش بالصدفة: الكويز ملهوش رندر للأجزاء ولا مفتاح بيقراها.
      const printable = ((batchRows ?? []) as unknown as PoolRow[])
        // إعادة فحص بوابة المصدر والفصل على الصف نفسه، زي عدّاد المواد.
        .filter((row) => sourceAllowedForStudent(row.source_book ?? null, sourceGate, bookGateOpen))
        // إعادة فحص بُعد الصف على الصف نفسه، زي بوابة المصدر بالحرف.
        .filter((row) => rowVisibleToScope(row, gradeScope))
        .filter((row) => wantedTopics.length === 0 || wantedTopics.includes((row.topic ?? "").trim()))
        .filter((row) => Array.isArray(row.options) && row.options.length >= 2
          && row.options.every((option) => typeof option === "string" && option.trim().length > 0)
          && typeof row.correct_index === "number"
          && row.correct_index >= 0 && row.correct_index < row.options.length)
        .filter((row) => !(Array.isArray((row as unknown as { parts?: unknown[] }).parts)
          && ((row as unknown as { parts: unknown[] }).parts.length > 0)))
        // نفس حكم الورقة المطبوعة بالظبط، بس بالشكل مسموح: الشكل المرفوع
        // جزء من السؤال، مش زيادة عليه.
        .filter((row) => isPrintable(row, true).ok);
      // القطعة: سؤال بيشاور على نص قراءة والطالب مش شايف النص = سؤال مش
      // إجابة. الصف اللي قطعته مش موجودة بيتشال قبل الاختيار.
      let passageTexts: Map<string, string>;
      try {
        passageTexts = await passageTextsFor(admin, printable.map((row) => row.passage_id ?? null));
      } catch {
        return Response.json({ error: "مقدرناش نقرا النصوص المقروءة دلوقتي. جرّب تاني." }, { status: 500 });
      }
      for (const row of printable) {
        const passage = passageFor(row, passageTexts);
        if (passage.ok) servable.push({ row, passage });
      }
    }
    const rows = servable.map((item) => item.row);
    const passageByRowId = new Map(servable.map((item) => [item.row.id, item.passage.text]));
    if (rows.length < input.num_questions) {
      return Response.json(
        { error: wantedTopics.length > 0 ? `الفصول اللي اخترتها فيها ${rows.length} سؤال جاهز بس، والاختبار طالب ${input.num_questions}. قلّل العدد أو زوّد فصول.` : `المادة دي فيها ${rows.length} سؤال جاهز بس، والكويز طالب ${input.num_questions}. قلّل العدد.` },
        { status: 422 }
      );
    }
    // الاختيار نفسه: ٢٥٪ صور بقدر التوفر في الجزئية، وتوزيع مستوى
    // متدرج، وعشوائية جوه كل خلية، وترتيب المحاولة من الأسهل للأصعب.
    // تقرير الخلط بيتحسب من اللي اتختار فعلًا وبيوصل للطالب في الرد.
    const { unique, spares } = dedupeServable();
    const selection = selectMix(unique.map(classifyRow), {
      count: input.num_questions,
      level: input.difficulty,
    });
    const pickedItems = [...selection.picked];
    if (pickedItems.length < input.num_questions) {
      // النسخ التوأم احتياطي أخير بدل كويز ناقص، زي ما كان.
      pickedItems.push(
        ...spares.slice(0, input.num_questions - pickedItems.length).map(classifyRow)
      );
    }
    const picked = pickedItems.map((item) => item.row);
    const mix = mixReportFor(pickedItems, {
      level: input.difficulty,
      requested: input.num_questions,
    });
    const { data: session, error: insertError } = await insertQuizSession({
        user_id: student.userId,
        subject: input.subject,
        // الفصل بيتسجّل على الجلسة لما الكويز لفصل واحد بس (أو موضوع
        // صريح): ده مصدر «وسام إكمال الفصل» في لوحة الطالب. كويز
        // متعدد الفصول أو المنهج كله مالوش فصل واحد يُنسب له، فيفضل
        // null بصدق بدل نسبة إنجاز لفصل ما اتحلّش لوحده.
        topic: input.topic || (wantedTopics.length === 1 ? wantedTopics[0] : null),
        language: student.studyLanguage,
        difficulty: input.difficulty,
        num_questions: picked.length,
        // null = كويز من غير وقت (العمود بقى يقبل null).
        time_limit_minutes: input.time_limit_minutes ?? null,
        source: "bank",
        status: "generating",
      });
    if (insertError || !session) {
      return Response.json({ error: "مقدرناش نعمل الكويز. جرّب تاني." }, { status: 500 });
    }
    // خلط اختيارات كل سؤال لكل محاولة، والإجابة بتفضل مربوطة باختيارها.
    // الترتيب بيتخزن في الجلسة نفسها، فتحديث الصفحة ما بيغيّروش.
    const optionOrders = picked.map((row) =>
      shuffleOptions({
        options: row.options as string[],
        optionsLatex: Array.isArray((row as { options_latex?: unknown }).options_latex) ? ((row as unknown as { options_latex: string[] }).options_latex) : null,
        correctIndex: row.correct_index,
        acceptedIndices: Array.isArray(row.accepted_indices) ? (row.accepted_indices as number[]) : null,
      })
    );
    const publicQuestions = picked.map((row, index) => ({
      id: index + 1,
      format: row.format ?? "mcq",
      question: row.question,
      options: optionOrders[index]!.options,
      options_latex: optionOrders[index]!.optionsLatex,
      // النص اللي السؤال بيتقرأ منه. بيتبعت مع السؤال نفسه، مش بيتقرأ وقت
      // العرض: لو اتقرأ وقت العرض ومكانش موجود، الطالب بيشوف سؤال بلا نص.
      passage: passageByRowId.get(row.id) ?? null,
      // أشكال السؤال: المسارات بس، زي ما هي في البنك. الرابط بيتوقّع وقت فتح
      // الكويز (شوف lib/quiz-figures)، لأن رابط بيعيش ساعة في جلسة بتفتح بعد
      // ساعة = سؤال مكسور بيشوفه الطالب اللي بيبطأ.
      figures: figurePathsOf(row.figures).map((path) => ({ path })),
    }));
    const answerKey = picked.map((row, index) => ({
      id: index + 1,
      format: row.format ?? "mcq",
      correct_index: optionOrders[index]!.correctIndex,
      explanation: row.explanation ?? "",
      // من كتب الشرح: الكتاب نفسه ولا احنا كتبناه. الواجهة بتعرض الفرق للطالب
      // (قرار المالك)، فالعمود لازم يسافر مع المفتاح مش يتقري وقت العرض.
      explanation_source: row.explanation_source ?? null,
      // المجموعة المقبولة بتتخزّن مع المفتاح: الكويز بيتصحح باللي كان وقت
      // توليده، مش باللي الصف بقى عليه بعدين.
      accepted_indices: optionOrders[index]!.acceptedIndices,
      // درجة السؤال من الصف: من غيرها التصحيح بيحسب كل سؤال بدرجة واحدة
      // حتى لو سؤال الوزارة بدرجتين، فالنتيجة المعروضة غير الحقيقية.
      marks: typeof row.marks === "number" && row.marks > 0 ? row.marks : 1,
      model_answer: row.model_answer ?? "",
      bank_row_id: row.id,
      // من أين جاءت الإجابة: الواجهة لازم تعرف قبل ما تسمّيها «نموذج الإجابة».
      // الحالة لوحدها مش كفاية: «official» على صف مصدره ناشر تجاري مش إجابة
      // وزارة، والقرار بيتاخد من الحالة + المصدر مع بعض (answerProvenance).
      answer_status: row.answer_status ?? null,
      // الواجهة مش محتاجة اسم الكتاب: محتاجة تعرف بس إذا كانت الإجابة رسمية
      // من الوزارة ولا منشورة. الاسم كان بيطلع في رد الشبكة للطالب (تسريب)،
      // فالقرار بيتاخد هنا مرة واحدة وبيوصل للواجهة كـ boolean (21 ديسمبر).
      // الوسم نفسه بيتحسب هنا وبس، ومابيتشال معاه اسم الكتاب.
      answer_badge: answerProvenance({ status: row.answer_status ?? "", source: row.source_book ?? null }).badge,
      answer_note: answerProvenance({ status: row.answer_status ?? "", source: row.source_book ?? null }).note,
    }));
    const { error: keyError } = await admin
      .from("quiz_answer_keys")
      .insert({ session_id: session.id, answer_key: answerKey });
    const { data: readyRows, error: readyError } = keyError
      ? { data: null, error: keyError }
      : await admin
          .from("quiz_sessions")
          .update({ questions: publicQuestions, num_questions: publicQuestions.length, status: "ready" })
          .eq("id", session.id)
          .select("id");
    if (keyError || readyError || !readyRows || readyRows.length === 0) {
      // كويز من غير مفتاح أو من غير أسئلة مايتقالش عليه «جاهز»: نعلّمه فاشل
      // ونقول للطالب يجرب تاني بدل ما يفتح اختبار مكسور.
      await admin.from("quiz_sessions").update({ status: "failed" }).eq("id", session.id);
      return Response.json({ error: "مقدرناش نجهّز الكويز. جرّب تاني." }, { status: 500 });
    }
    return Response.json({ ok: true, session_id: session.id, source: "bank", mix }, { status: 201 });
  }

  // نص المادة إن اختار الطالب: الأسئلة تقتبس منه بدل ذاكرة النموذج.
  let sourceText: string | null = null;
  if (input.material_id) {
    const { data: material } = await admin
      .from("student_materials")
      .select("extracted_text, text_state")
      .eq("id", input.material_id)
      .eq("user_id", student.userId)
      .maybeSingle();
    if (!material || material.text_state !== "ok" || !material.extracted_text) {
      return Response.json({ error: "الملف ده مش مقروء، فمينفعش نبني منه أسئلة." }, { status: 422 });
    }
    sourceText = material.extracted_text as string;
  }

  // مرجع الأسلوب: نفس المرحلة والصف والمادة بس. لو مفيش كتاب خارجي مفهرس
  // للصف ده، بيرجع فاضي والتوليد بيكمل من المنهج من غير مرجع.
  const styleGuide = await styleGuideForStudent(admin, {
    userId: student.userId,
    subjectName: input.subject,
    query: input.topic?.trim() || (sourceText ? sourceText.slice(0, 800) : input.subject),
  });

  const { data: session, error: insertError } = await insertQuizSession({
      user_id: student.userId,
      subject: input.subject,
      topic: input.topic || null,
      language: student.studyLanguage,
      difficulty: input.difficulty,
      num_questions: input.num_questions,
      time_limit_minutes: input.time_limit_minutes ?? 0,
      status: "generating",
    });

  if (insertError || !session) {
    return Response.json({ error: "مقدرناش نعمل الكويز. جرّب تاني." }, { status: 500 });
  }

  try {
    const generated = await generateQuizQuestions({
      subject: input.subject,
      topic: input.topic ?? null,
      difficulty: input.difficulty,
      questionCount: input.num_questions,
      languageName: LANGUAGE_NAMES[student.studyLanguage] ?? "العربية",
      age: student.age,
      formats: input.formats as QuestionFormat[] | undefined,
      sourceText,
      styleGuide: styleGuide.prompt || null,
    });
    // لا سؤال يوصل لطالب ومفتاحه غير محقَّق: تحقّق حتمي + حلّ مستقل بلا رؤية المفتاح.
    let items = generated.questions;

    // بوابة التحويل: سؤال بيسأل عن صدق عبارة من الورقة ومفتاحه بيقول حكم غير
    // حكم الورقة — أو الورقة مالها حكم معروف — مبيعدّيش. الحكم المتاح بيتقارن،
    // والمش متاح بيتوقف للمراجعة بدل ما يعدّي ساكت، لأن ده بالظبط اللي خلّى
    // الغلط يتولّد مرتين من غير ما حد ياخد باله.
    if (sourceText && sourceText.trim()) {
      const gated = items.filter((item) => {
        const verdict = gateTransformedStatement(
          {
            question: item.question,
            options: item.options,
            correct_index: item.correct_index,
            model_answer: item.model_answer ?? undefined,
          },
          sourceText,
          null
        );
        if (verdict.outcome === "pass") return true;
        console.warn(
          "[quiz] بوابة التحويل:",
          verdict.outcome,
          JSON.stringify({ q: item.question.slice(0, 80), why: verdict.note })
        );
        return false;
      });
      if (gated.length !== items.length) {
        console.warn(
          `[quiz] بوابة التحويل حجزت ${items.length - gated.length} سؤال من ${items.length} للمراجعة.`
        );
      }
      items = gated;
    }

    let checked = await verifyQuizQuestions(items);
    for (let attempt = 0; attempt < 2 && checked.kept.length < input.num_questions; attempt++) {
      const missing = input.num_questions - checked.kept.length;
      const extra = await generateQuizQuestions({
        subject: input.subject,
        topic: input.topic ?? null,
        difficulty: input.difficulty,
        questionCount: Math.max(3, missing),
        languageName: LANGUAGE_NAMES[student.studyLanguage] ?? "العربية",
        age: student.age,
        formats: input.formats as QuestionFormat[] | undefined,
        sourceText,
        styleGuide: styleGuide.prompt || null,
      });
      const rechecked = await verifyQuizQuestions(extra.questions);
      checked = {
        kept: [...checked.kept, ...rechecked.kept],
        dropped: [...checked.dropped, ...rechecked.dropped],
      };
    }
    if (checked.dropped.length > 0) {
      console.warn(
        "[quiz] أسئلة مرفوضة:",
        JSON.stringify(
          checked.dropped.map((d) => ({ q: d.question.question.slice(0, 80), why: d.reasons })),
          null,
          1
        )
      );
    }
    // نقل حرفي من مرجع الأسلوب التجاري = سؤال مسقط، مش سؤال طالب.
    checked.kept = checked.kept.filter(
      (q) => !containsStyleGuideOverlap(`${q.question} ${q.explanation ?? ""}`, styleGuide.passages)
    );
    items = checked.kept.slice(0, input.num_questions);
    if (items.length < input.num_questions) {
      throw new Error(
        `مقدرناش نجهّز ${input.num_questions} سؤال بمفاتيح موثوقة (اتجهّز ${items.length}).`
      );
    }

    // بوابة المصدر: لو الطالب رفع مادة، السؤال اللي مش منها بيتشال بدل ما
    // يتقدّم للطالب على إنه من مادته. ولو اللي فضل أقل من تلاتة، الكويز
    // بيقف ويقول الحقيقة بدل ما يكمّل من المعرفة العامة.
    if (sourceText && sourceText.trim()) {
      const grounding = await checkQuizGrounding(
        items.map((q, index) => ({ number: index + 1, text: q.question })),
        sourceText
      );
      const kept = items.filter((_, index) => grounding[index]?.grounded !== false);
      if (kept.length < 3) {
        throw new Error(
          "المادة اللي رفعتها مش كفاية لعمل كويز منها. جرّب ترفع جزء أكبر من المادة، أو اعمل الكويز من غير ربط بملف."
        );
      }
      items = kept;
    }

    // الأسئلة اللي عدّت الفحص بتتحفظ في بنك الأسئلة الجاهزة، فالجولات بعد كده
    // بتسحب من محتوى موثوق بدل ما تولّد لحظة الطلب.
    // ختم الصف/النظام/الشعبة على المحصود (هجرة 062): سؤال اتولد
    // لطالب أولى من مذكراته ما يبقاش grade=null فيظهر لتالتة بس.
    const harvestScope = await personalizationFor(student.userId)
      .then((p) => p.gradeScope)
      .catch(() => null);
    await harvestQuestions(admin, {
      subject: input.subject,
      level: input.difficulty,
      questions: items as unknown as { question?: string }[],
      styleSources: styleGuide.sources,
      gradeScope: harvestScope,
    });

    const publicQuestions = items.map((q, index) => ({
      id: index + 1,
      format: q.format,
      question: q.question,
      options: q.options,
    }));
    const answerKey = items.map((q, index) => ({
      id: index + 1,
      format: q.format,
      correct_index: q.correct_index,
      explanation: q.explanation,
      model_answer: q.model_answer,
      scoring_points: q.scoring_points,
    }));

    const { error: keyError } = await admin
      .from("quiz_answer_keys")
      .insert({ session_id: session.id, answer_key: answerKey });
    if (keyError) throw new Error("key");

    const { error: updateError } = await admin
      .from("quiz_sessions")
      .update({
        questions: publicQuestions,
        num_questions: publicQuestions.length,
        status: "ready",
      })
      .eq("id", session.id);
    if (updateError) throw new Error("update");

    return Response.json({ ok: true, session_id: session.id }, { status: 201 });
  } catch (error) {
    await admin
      .from("quiz_sessions")
      .update({ status: "failed" })
      .eq("id", session.id);
    // السبب الحقيقي في اللوج فقط؛ الرد للمستخدم جملة عربية بلا أي كود.
    logAiError("quiz-generate", error);
    return Response.json(
      { error: aiErrorMessage(error, "مقدرناش نولّد الأسئلة. جرّب تاني."), code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
