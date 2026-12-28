import { unstable_cache } from "next/cache";
import { contentLanguageOf } from "@/lib/question-language-core";
import { createAdminClient } from "@/lib/supabase/server";
import { parallelPages } from "@/lib/perf-cache";
import { signupOptions } from "@/lib/signup-options";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import {
  MINISTRY_SOURCE_BOOK,
  inList,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
} from "@/lib/source-books";
import { passageTextsFor } from "@/lib/passages";
import { canReadBooks } from "@/lib/books-gate";
import {
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import {
  assertSubjectAllowed,
  normalizeSubjectName,
  personalizationFor,
  personalizationFromOptions,
  type Personalization,
} from "@/lib/student-personalization";

/**
 * مسار الطالب (شعبة): علمي علوم، علمي رياضة، أدبي، أزهر.
 *
 * القاعدة اللي الملف ده بيخدمها: الطالب بيشوف مواده هو بس، والعدد اللي بيتعرض
 * جنب المادة هو عدد الأسئلة اللي فعلاً بتطبع من البنك، مش عدد صفوف خام.
 * عشان الرقم ما يوعدش بحاجة مش موجودة، العدّاد هنا بيستخدم نفس شرط مسار الورقة:
 *   answer_status في (official, derived, published_third_party)
 *   و needs_figure مش true إلا لو الشكل مرفوع معاه
 *   و (model_answer موجود أو السؤال بأجزاء)
 * أي تغيير في الشرط ده لازم يتعمل هنا وفي مسار الورقة في نفس اللحظة.
 */

export const PRINTABLE_ANSWER_STATUSES = ["official", "derived", "published_third_party"] as const;

/**
 * وضع «تدريب على أسئلة الوزارة» بيعرض أسئلة من امتحانات الوزارة نفسها بس.
 * العنوان وعد، والوعد بيتحقق من `source_book` مش من نية اللي حمّل الصف:
 * كتاب تجاري فيه أسئلة وزارة منقولة مكانه مش هنا، حتى لو سؤاله سليم.
 */
/**
 * بادئة مصدر الوزارة معرّفة في `lib/source-books` (مصدر حقيقة بوابة
 * المصدر الواحد) وبتتعاد تصديرها من هنا عشان مستورديها الحاليين.
 * المطابقة بالبادئة مش بالنص الكامل: الصفوف بتخزّن المصدر بصيغتين
 * («وزارة التربية والتعليم» و«… — امتحانات الثانوية العامة 2023»)،
 * والمطابقة الكاملة كانت بتخفي الصيغة التانية.
 */
export { MINISTRY_SOURCE_BOOK };

export function isMinistrySourceBook(source: string | null | undefined): boolean {
  if (!source) return false;
  return source.trim().startsWith(MINISTRY_SOURCE_BOOK);
}

export interface TrackSubject {
  id: string;
  name: string;
  language?: string;
  printable: number;
  /** أسئلة في البنك بس لسه مش جاهزة للطبع (رموز، اختيارات، شكل). */
  waiting: number;
  /** الجزء اللي مستني رموز علمية تتكتب، وهو أكبر سبب عادةً. */
  waitingSymbols: number;
}

export interface SubjectCount {
  printable: number;
  waiting: number;
  waitingSymbols: number;
}

export interface StudentTrackContext {
  trackId: string | null;
  trackName: string | null;
  gradeId: string | null;
  subjects: TrackSubject[];
}


/**
 * عدد الأسئلة القابلة للطبع لكل مادة، بنفس حكم الورقة بالظبط.
 *
 * قبل كده كان العدّاد بيعدّ الصفوف اللي عدّت شرط قاعدة البيانات بس، والورقة
 * بعد كده بترفض جزء منها (اختيار فيه رموز علمية من غير LaTeX، أو أقل من
 * أربع اختيارات، أو سؤال بيشاور على شكل مش مقصوص). يعني الطالب كان بيشوف رقم
 * أكبر من اللي ممكن يوصله، والكويز بياخد من نفس البركة الواسعة. دلوقتي العدّاد
 * والكويز والورقة بيستخدموا نفس الدالة، والفرق بيتقال بالنص: كام سؤال مستني.
 */
// العدّ بيمسح صفوف البنك القابلة للطبع (~١٢٠ ألف صف) بنفس حكم الورقة،
// فهو أثقل حساب في مسار الطالب. قبل الإصلاح كان بيتخزن ٥ دقائق في ذاكرة
// كل instance لوحده وصفحاته متسلسلة: كل instance بارد يعيد المسح كله،
// وده كان بيخنق قاعدة البيانات وبيعلّق التسجيل واللاندنج معاه.
// دلوقتي: Data Cache مشترك ٣٠ دقيقة (stale بيتخدم أثناء التحديث)،
// صفحات متوازية بحد ٦، ومهلة إلغاء لكل صفحة. فشل أي صفحة بيرمي بدل
// عدّاد ناقص صامت بيتخزن ويكدب على الطالب.
async function loadPrintableCountsFromTable(
  bookGateOpen: boolean
): Promise<[string, SubjectCount][] | null> {
  // جدول ملخص في قاعدة البيانات (migration 048) بيتحسب بـSQL مرة واحدة
  // وبيتحدث بـcron يومي: قراءته ~٣٠ صف. المسح الكامل من التطبيق كان
  // بيفشل تحت ضغط القاعدة فالكاش عمره ما سخن والعدّاد وقع/كذب.
  // الملخص القديم بيتخدم زي ما هو لحد التحديث الجاي — رقم متأخر ساعات
  // أصدق من صفر أو تعليق، والبوابة نفسها لسه بتتحقق صف صف وقت التقديم.
  // من هجرة 062 الملخص ببُعد الصف/النظام/الشعبة: المفتاح
  // مادة\0لغة\0صف\0نظام\0شعبة، والصف الفاضي = تالتة القديمة (null).
  // قبل الهجرة الأعمدة مش موجودة: القراءة بتقع فنرجع للشكل القديم
  // ونعامل كله كتالتة — نفس الحقيقة قبل تحميل أولى/تانية.
  const admin = createAdminClient();
  type CacheRow = {
    subject: string;
    language: string | null;
    grade?: number | null;
    system?: string | null;
    track?: string | null;
    printable: number;
    waiting: number;
    waiting_symbols: number;
  };
  const keyOf = (row: CacheRow) =>
    `${row.subject}\u0000${row.language ?? ""}\u0000${row.grade ?? ""}\u0000${row.system ?? ""}\u0000${row.track ?? ""}`;
  const toEntries = (rows: CacheRow[]): [string, SubjectCount][] =>
    rows.map((row) => [
      keyOf(row),
      {
        printable: Number(row.printable),
        waiting: Number(row.waiting),
        waitingSymbols: Number(row.waiting_symbols),
      },
    ]);
  const graded = await admin
    .from("printable_counts_cache" as never)
    .select("subject, language, grade, system, track, printable, waiting, waiting_symbols")
    .eq("gate_open", bookGateOpen)
    .abortSignal(AbortSignal.timeout(5000));
  if (!graded.error && graded.data && graded.data.length > 0) {
    return toEntries(graded.data as unknown as CacheRow[]);
  }
  if (graded.error) {
    const legacy = await admin
      .from("printable_counts_cache" as never)
      .select("subject, language, printable, waiting, waiting_symbols")
      .eq("gate_open", bookGateOpen)
      .abortSignal(AbortSignal.timeout(5000));
    if (!legacy.error && legacy.data && legacy.data.length > 0) {
      return toEntries(legacy.data as unknown as CacheRow[]);
    }
  }
  return null;
}

// قبول أولى/تانية (28 ديسمبر 2026): جدول الملخص كان صح (رياضيات
// أولى 809) والطالب شاف صفر، لأن القراءة كلها كانت ورا Data Cache
// بنص ساعة اتعبّى قبل التحميل ومحدش أبطله بعده. قراءة الجدول نفسها
// ~150 صف رخيصة، فبتتقرا مباشرة كل طلب وتبان فور تحديث الملخص؛
// اللي يفضل مخزّن هو المسح الثقيل الاحتياطي بس، لما الجدول فاضي
// أو القراءة تقع.
const cachedHeavyPrintableCounts = unstable_cache(
  async (bookGateOpen: boolean): Promise<[string, SubjectCount][]> => [
    ...(await computePrintableCountsBySubject(bookGateOpen)).entries(),
  ],
  ["printable-counts-heavy-v5"],
  {
    revalidate: 1800,
    tags: ["printable-counts"],
  }
);

async function loadPrintableCounts(
  bookGateOpen: boolean
): Promise<[string, SubjectCount][]> {
  return (
    (await loadPrintableCountsFromTable(bookGateOpen)) ??
    cachedHeavyPrintableCounts(bookGateOpen)
  );
}

/** نطاق تالتة القديم الافتراضي لما المستدعي معندوش طالب بعينه. */
export const LEGACY_GRADE_SCOPE: StudentGradeScope = {
  grade: 3,
  system: "general",
  track: null,
};

/**
 * عدّادات المواد لطالب بعينه: بيجمع صفوف الملخص اللي من منهجه بس
 * (صف/نظام/شعبة — `rowVisibleToScope`) ويرجع مفتاح مادة\0لغة زي
 * ما المستدعين متعودين. عدّاد أولى ما بيجمعش تالتة والعكس.
 */
export async function printableCountsBySubject(
  bookGateOpen = false,
  scope: StudentGradeScope = LEGACY_GRADE_SCOPE
): Promise<Map<string, SubjectCount>> {
  const entries = await loadPrintableCounts(bookGateOpen);
  const counts = new Map<string, SubjectCount>();
  for (const [key, value] of entries) {
    const [subject, language, grade, system, track] = key.split("\u0000");
    if (!subject) continue;
    const visible = rowVisibleToScope(
      {
        grade: grade ? Number(grade) : null,
        system: system || null,
        track: track || null,
      },
      scope
    );
    if (!visible) continue;
    const mapKey = `${subject}\u0000${language ?? ""}`;
    const current = counts.get(mapKey) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    current.printable += value.printable;
    current.waiting += value.waiting;
    current.waitingSymbols += value.waitingSymbols;
    counts.set(mapKey, current);
  }
  return counts;
}

async function computePrintableCountsBySubject(
  bookGateOpen = false
): Promise<Map<string, SubjectCount>> {
  const admin = createAdminClient();
  // المفتاح مادة + لغة: فلتر «عربي بس» بتاع الورقة صح لورقة عربي وغلط لمادة
  // إنجليزي أو فرنسي — لو اتطبق عليها بيصفّرها، والمادة تختفي ورا «بتنزل قريب»
  // وكأنها ناقصة محتوى. فكل مادة بتتعد بلغتها هي.
  const counts = new Map<string, SubjectCount>();
  const keyOf = (
    subject: string,
    language: string | null,
    row: { grade?: number | null; system?: string | null; track?: string | null }
  ) =>
    `${subject}\u0000${language ?? ""}\u0000${row.grade ?? ""}\u0000${row.system ?? ""}\u0000${row.track ?? ""}`;
  const bump = (
    subject: string,
    language: string | null,
    key: keyof SubjectCount,
    row: { grade?: number | null; system?: string | null; track?: string | null } = {}
  ) => {
    const mapKey = keyOf(subject, language, row);
    const current = counts.get(mapKey) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    current[key] += 1;
    counts.set(mapKey, current);
  };
  // fail-closed: فشل قراءة بوابة الكتب بيرمي وبيطلع لحد خطأ قسم الطالب
  // (student/error.tsx) بدل عدّاد يفتح كتاب مقفول أو يصفّر مواد موجودة.
  const gate = await studentSourceGate(admin);
  const hidden = gate.hidden;
  const pageSize = 1000;
  // View خفيفة (migration 047): الحكم من غير جلب model_answer/parts/figures
  // كاملة لكل صف — ده كان أثقل جزء في المسح وبيفشّله تحت الضغط.
  const columns =
    "subject, language, grade, system, track, format, question, options, options_latex, first_figure, has_figure, answer_status, needs_figure, has_model_answer, parts_count, parts_missing_answer, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book";

  const buildQuery = (select: string, head = false) => {
    let query = admin
      .from("question_bank_light" as never)
      .select(select, head ? { count: "exact", head: true } : undefined)
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,first_figure.not.is.null")
      .or("has_model_answer.eq.true,parts_count.gt.0")
      // نفس شروط الورقة بالحرف: الشكل المشكوك فيه، والسؤال بمفتاح مزدوج،
      // والسؤال مش العربي كله بره الحساب. من غير التلاتة دول العدّاد بيطلع
      // أعلى من رقم شاشة المدرس بـ47 سؤال، والطالب بيفتكر إن عنده أكتر.
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      // الكويز بياخد النسخة المفضّلة بس لما الصف له توأم: العدّاد بيعدّ اللي
      // الكويز بياخده فعلًا، مش اللي في الجدول.
      .or("preferred.is.null,preferred.eq.true")
      .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null");
    // بوابة المصدر نفسها اللي الكويز بيسألها (lib/source-books): الطالب
    // العادي بيعدّ له الوزاري الرسمي والأصلي الداخلي والمرخّص الموثّق بس،
    // والتجاري غير الموثّق مايتعدّش. الافتراضي مقفول، والغياب مش فتح.
    // الشرط بيتحط لما بوابة الكتب مقفولة بس: حطه دائمًا كان بيشيل أي صف
    // `source_book` بتاعه فاضي من عدّاد المالك — ١١ صف رياضيات مثلًا.
    if (!bookGateOpen) query = query.or(regularStudentSourceFilter(gate));
    return query;
  };

  // عدّ خفيف الأول عشان الصفحات تمشي متوازية بدل ١٢٠ طلب متسلسل.
  const { count: total, error: countError } = await buildQuery("id", true).abortSignal(
    AbortSignal.timeout(15000)
  );
  if (countError || typeof total !== "number") {
    throw new Error("printable counts: count query failed", {
      cause: countError ?? undefined,
    });
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  type CountRow = BankQuestion & {
    subject: string | null;
    language: string | null;
    grade?: number | null;
    system?: string | null;
    track?: string | null;
    correct_index?: number | null;
    passage_id?: string | null;
    source_book?: string | null;
  };

  await parallelPages<CountRow>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * pageSize;
    // ترتيب ثابت قبل الصفحات: `range` من غير `order by` مش مضمون يرجع نفس
    // الترتيب كل صفحة، فصفوف بتتكرر وصفوف بتتخطى — ١١ صف رياضيات كانوا
    // ناقصين من العدّاد لهذا السبب بالظبط، والكويز بيسلّمهم.
    const { data, error } = await buildQuery(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1)
      .abortSignal(AbortSignal.timeout(20000));
    if (error || !data) {
      throw new Error("printable counts: page query failed", {
        cause: error ?? undefined,
      });
    }
    const rows = (data as unknown as (CountRow & {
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
    })) as unknown as CountRow[];
    // القطع: الصف اللي بيشاور على قطعة مش موجودة الكويز بيشيله، فالعدّاد بيشيله
    // كمان. الفشل بيقفل: لو قراءة القطع وقعت، الصفوف اللي بتشاور على قطعة
    // بتتحسب «مستنية» مش «جاهزة».
    let passageTexts: Map<string, string> | null = null;
    const passageIds = rows.map((row) => row.passage_id ?? null);
    if (passageIds.some(Boolean)) {
      try {
        passageTexts = await passageTextsFor(admin, passageIds);
      } catch {
        passageTexts = null;
      }
    }
    for (const row of rows) {
      if (!row.subject) continue;
      // إعادة فحص بوابة المصدر على الصف نفسه: شرط القاعدة ترشيح، والحكم
      // الأخير هنا — صف مصدره مش مسموح للطالب ده مايتعدّش لا جاهز ولا مستني.
      if (!sourceAllowedForStudent(row.source_book ?? null, gate, bookGateOpen)) continue;
      const language = row.language ?? null;
      // نفس شكل الكويز: أقل من اختيارين، أو مفتاح مش رقمي، أو صف بأجزاء —
      // الكويز بيفلترهم قبل ما يسأل isPrintable، فالعدّاد بيفلترهم برضه.
      const quizShaped =
        Array.isArray(row.options) &&
        row.options.length >= 2 &&
        typeof row.correct_index === "number" &&
        !(Array.isArray((row as unknown as { parts?: unknown[] }).parts) &&
          ((row as unknown as { parts: unknown[] }).parts.length > 0));
      if (!quizShaped) {
        bump(row.subject, language, "waiting", row);
        continue;
      }
      if (row.passage_id && !passageTexts?.has(row.passage_id)) {
        bump(row.subject, language, "waiting", row);
        continue;
      }
      const verdict = isPrintable(row, true);
      if (verdict.ok) {
        bump(row.subject, language, "printable", row);
        continue;
      }
      bump(row.subject, language, "waiting", row);
      if ((verdict.reason ?? "").startsWith("الاختيار رقم")) bump(row.subject, language, "waitingSymbols", row);
    }
    return rows;
  });
  return counts;
}

/**
 * لغة صفوف المادة ولغة أسئلة الطالب: القاعدة في question-language-core
 * (وحدة نقية مختبرة بالبنش)، وهنا إعادة تصدير عشان المستوردين القدام.
 * عمود language في جدول subjects مش بيفرّق: كل المواد مسجّلة "ar" حتى
 * اللغة الإنجليزية، فالفلتر اللي بيقول "عربي بس" بيصفّر مواد اللغات.
 */
export {
  contentLanguageOf,
  questionLanguageFor,
  questionLanguageOrFilter,
  rowMatchesQuestionLanguage,
} from "@/lib/question-language-core";

/**
 * مواد الطالب المخصصة مع العدد القابل للطبع لكل واحدة.
 * المواد نفسها من وحدة التخصيص الموحدة (صف + شعبة من خريطة المنهج)،
 * والعدّادات من كاش الملخص — مفيش استعلام حي في الطلب العادي.
 */
export async function subjectsForPersonalization(
  personalization: Personalization,
  bookGateOpen = false
): Promise<TrackSubject[]> {
  if (!personalization.complete || personalization.subjects.length === 0) {
    return [];
  }
  const counts = await printableCountsBySubject(bookGateOpen, personalization.gradeScope);
  const sum = (subjectName: string, language: string | null): SubjectCount => {
    const own = counts.get(`${subjectName}\u0000${language ?? ""}`) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    // الصفوف اللي مالهاش لغة مسجّلة بتنفع للمادة في أي لغة.
    const unlabelled = counts.get(`${subjectName}\u0000`) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    if (language === null) return own;
    return {
      printable: own.printable + unlabelled.printable,
      waiting: own.waiting + unlabelled.waiting,
      waitingSymbols: own.waitingSymbols + unlabelled.waitingSymbols,
    };
  };

  return personalization.subjects.map((subject) => {
    const count = sum(subject.name, contentLanguageOf(subject.name));
    return {
      id: subject.id,
      name: subject.name,
      language: contentLanguageOf(subject.name),
      printable: count.printable,
      waiting: count.waiting,
      waitingSymbols: count.waitingSymbols,
    };
  });
  // مادة بعدد صفر بتفضل ظاهرة «قريبًا» بدل ما تختفي: رياضيات هي المادة اللي
  // بتعرّف علمي رياضة، وإخفاؤها بيخلي الطالب يفتكر شعبته ناقصة. العدد بيقول
  // الحقيقة، والحالة بتقول إنها جاية.
}

/** مواد شعبة بعينها مع العدّادات — غلاف توافق فوق التخصيص الموحد. */
export async function subjectsForTrack(
  trackId: string | null,
  bookGateOpen = false
): Promise<TrackSubject[]> {
  if (!trackId) return [];
  const options = await signupOptions();
  const track = options.tracks.find((item) => item.id === trackId);
  if (!track) return [];
  return subjectsForPersonalization(
    personalizationFromOptions(options, track.grade_id, track.id),
    bookGateOpen
  );
}

/** مسار الطالب الحالي ومواده المخصصة، أو ملف ناقص بلا مواد. */
export async function studentTrackFor(
  userId: string,
  callerEmail?: string | null
): Promise<StudentTrackContext> {
  const admin = createAdminClient();
  // نفس حساب الكويز بالحرف: البوابة على إيميل صاحب الحساب، والفشل بيقفل.
  // الإيميل بييجي من الجلسة لو متاح بدل استدعاء Auth Admin إضافي.
  const [personalization, email] = await Promise.all([
    personalizationFor(userId),
    callerEmail !== undefined
      ? Promise.resolve(callerEmail)
      : admin.auth.admin
          .getUserById(userId)
          .then((result) => result.data.user?.email ?? null)
          .catch(() => null),
  ]);
  return {
    trackId: personalization.trackId,
    trackName: personalization.trackName,
    gradeId: personalization.gradeId,
    subjects: await subjectsForPersonalization(
      personalization,
      canReadBooks(email)
    ),
  };
}

/**
 * هل المادة دي من مواد مسار الطالب؟ الحارس اللي بيمنع الطلب المباشر.
 * بينده وحدة التخصيص الموحدة، فحكمه نفس حكم كل الأسطح بالحرف.
 */
export async function subjectAllowedForStudent(
  userId: string,
  subjectName: string
): Promise<{
  allowed: boolean;
  trackId: string | null;
  subjectId: string | null;
  profileIncomplete: boolean;
}> {
  const guard = await assertSubjectAllowed(userId, subjectName);
  const subject =
    guard.personalization.subjects.find(
      (item) =>
        item.name === subjectName.trim() ||
        normalizeSubjectName(item.name) === normalizeSubjectName(subjectName)
    ) ?? null;
  return {
    allowed: guard.allowed,
    trackId: guard.personalization.trackId,
    subjectId: subject?.id ?? null,
    profileIncomplete: guard.profileIncomplete,
  };
}
