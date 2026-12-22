import { createAdminClient } from "@/lib/supabase/server";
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

interface ProfileRow {
  track_id: string | null;
  grade_id: string | null;
}

async function profileOf(userId: string): Promise<ProfileRow> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("student_profiles")
    .select("track_id, grade_id")
    .eq("user_id", userId)
    .maybeSingle<ProfileRow>();
  return { track_id: data?.track_id ?? null, grade_id: data?.grade_id ?? null };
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
// العدّ بيمسح كل صفوف البنك القابلة للطبع صفحة صفحة، وده كان بيخلي
// /api/student/options ياخد ~16 ثانية في كل طلب. النتيجة بتتخزن 5 دقائق
// في ذاكرة العملية (لكل وضع بوابة على حدة) والطلبات المتزامنة بتشارك
// نفس الحساب بدل ما كل طلب يعيد المسح.
const countsCache = new Map<boolean, { at: number; promise: Promise<Map<string, SubjectCount>> }>();
const COUNTS_TTL_MS = 5 * 60 * 1000;

export function printableCountsBySubject(
  bookGateOpen = false
): Promise<Map<string, SubjectCount>> {
  const hit = countsCache.get(bookGateOpen);
  if (hit && Date.now() - hit.at < COUNTS_TTL_MS) return hit.promise;
  const promise = computePrintableCountsBySubject(bookGateOpen).catch((error) => {
    countsCache.delete(bookGateOpen);
    throw error;
  });
  countsCache.set(bookGateOpen, { at: Date.now(), promise });
  return promise;
}

async function computePrintableCountsBySubject(
  bookGateOpen = false
): Promise<Map<string, SubjectCount>> {
  const admin = createAdminClient();
  // المفتاح مادة + لغة: فلتر «عربي بس» بتاع الورقة صح لورقة عربي وغلط لمادة
  // إنجليزي أو فرنسي — لو اتطبق عليها بيصفّرها، والمادة تختفي ورا «بتنزل قريب»
  // وكأنها ناقصة محتوى. فكل مادة بتتعد بلغتها هي.
  const counts = new Map<string, SubjectCount>();
  const keyOf = (subject: string, language: string | null) => `${subject}\u0000${language ?? ""}`;
  const bump = (subject: string, language: string | null, key: keyof SubjectCount) => {
    const mapKey = keyOf(subject, language);
    const current = counts.get(mapKey) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    current[key] += 1;
    counts.set(mapKey, current);
  };
  // fail-closed: فشل قراءة بوابة الكتب بيرمي وبيطلع لحد خطأ قسم الطالب
  // (student/error.tsx) بدل عدّاد يفتح كتاب مقفول أو يصفّر مواد موجودة.
  const gate = await studentSourceGate(admin);
  const hidden = gate.hidden;
  const pageSize = 1000;
  const columns =
    "subject, language, format, question, options, options_latex, figures, has_figure, answer_status, needs_figure, model_answer, parts, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book";
  for (let from = 0; ; from += pageSize) {
    let pageQuery = admin
      .from("question_bank")
      .select(columns)
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .or("model_answer.not.is.null,parts.not.is.null")
      // نفس شروط الورقة بالحرف: الشكل المشكوك فيه، والسؤال بمفتاح مزدوج،
      // والسؤال مش العربي كله بره الحساب. من غير التلاتة دول العدّاد بيطلع
      // أعلى من رقم شاشة المدرس بـ47 سؤال، والطالب بيفتكر إن عنده أكتر.
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      // الكويز بياخد النسخة المفضّلة بس لما الصف له توأم: العدّاد بيعدّ اللي
      // الكويز بياخده فعلًا، مش اللي في الجدول.
      .or("preferred.is.null,preferred.eq.true")
      .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null")
      // بوابة المصدر نفسها اللي الكويز بيسألها (lib/source-books): الطالب
      // العادي بيعدّ له الوزاري الرسمي والأصلي الداخلي والمرخّص الموثّق بس،
      // والتجاري غير الموثّق مايتعدّش. الافتراضي مقفول، والغياب مش فتح.
      // الشرط بيتحط لما بوابة الكتب مقفولة بس: حطه دائمًا كان بيشيل أي صف
      // `source_book` بتاعه فاضي من عدّاد المالك — ١١ صف رياضيات مثلًا.
      ;
    if (!bookGateOpen) pageQuery = pageQuery.or(regularStudentSourceFilter(gate));
    // ترتيب ثابت قبل الصفحات: `range` من غير `order by` مش مضمون يرجع نفس
    // الترتيب كل صفحة، فصفوف بتتكرر وصفوف بتتخطى — ١١ صف رياضيات كانوا
    // ناقصين من العدّاد لهذا السبب بالظبط، والكويز بيسلّمهم.
    const { data, error } = await pageQuery
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    // القطع: الصف اللي بيشاور على قطعة مش موجودة الكويز بيشيله، فالعدّاد بيشيله
    // كمان. الفشل بيقفل: لو قراءة القطع وقعت، الصفوف اللي بتشاور على قطعة
    // بتتحسب «مستنية» مش «جاهزة».
    let passageTexts: Map<string, string> | null = null;
    const passageIds = (data as unknown as { passage_id?: string | null }[]).map((row) => row.passage_id ?? null);
    if (passageIds.some(Boolean)) {
      try {
        passageTexts = await passageTextsFor(admin, passageIds);
      } catch {
        passageTexts = null;
      }
    }
    for (const row of data as unknown as (BankQuestion & { subject: string | null; language: string | null; correct_index?: number | null; passage_id?: string | null; source_book?: string | null })[]) {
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
        bump(row.subject, language, "waiting");
        continue;
      }
      if (row.passage_id && !passageTexts?.has(row.passage_id)) {
        bump(row.subject, language, "waiting");
        continue;
      }
      const verdict = isPrintable(row, true);
      if (verdict.ok) {
        bump(row.subject, language, "printable");
        continue;
      }
      bump(row.subject, language, "waiting");
      if ((verdict.reason ?? "").startsWith("الاختيار رقم")) bump(row.subject, language, "waitingSymbols");
    }
    if (data.length < pageSize) break;
  }
  return counts;
}


/**
 * اللغة اللي صفوف المادة المفروض تكون بيها.
 *
 * عمود language في جدول subjects مش بيفرّق: كل المواد مسجّلة "ar" حتى اللغة
 * الإنجليزية، وصفوف مادة اللغة الإنجليزية مسجّلة "en". فالفلتر اللي بيقول
 * "عربي بس" بيصفّر كل مواد اللغات — وده اللي حصل فعلًا وحوّل الإنجليزية من
 * 1,182 لصفر. القاعدة هنا: مادة اللغة بتتقرا بلغة اللغة اللي بتدرّسها.
 */
export function contentLanguageOf(subjectName: string): string {
  const name = subjectName.replace(/\s+/g, " ").trim();
  const map: [string, string][] = [
    ["الإنجليزية", "en"],
    ["الفرنسية", "fr"],
    ["الألمانية", "de"],
    ["الإيطالية", "it"],
    ["الإسبانية", "es"],
    ["الصينية", "zh"],
    ["اليابانية", "ja"],
  ];
  for (const [needle, code] of map) {
    if (name.includes(needle)) return code;
  }
  return "ar";
}

/** مواد المسار مع العدد القابل للطبع لكل واحدة. */
export async function subjectsForTrack(
  trackId: string | null,
  bookGateOpen = false
): Promise<TrackSubject[]> {
  const admin = createAdminClient();
  const counts = await printableCountsBySubject(bookGateOpen);
  if (!trackId) return [];

  const { data: links } = await admin
    .from("subject_grades")
    .select("subject_id")
    .eq("track_id", trackId);
  const allowed = new Set((links ?? []).map((row) => (row as { subject_id: string }).subject_id));
  if (allowed.size === 0) return [];

  const { data: subjects } = await admin
    .from("subjects")
    .select("id, name, language")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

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

  return ((subjects ?? []) as { id: string; name: string; language: string | null }[])
    .filter((subject) => allowed.has(subject.id))
    .map((subject) => {
      const count = sum(subject.name, contentLanguageOf(subject.name));
      return {
        id: subject.id,
        name: subject.name,
        language: contentLanguageOf(subject.name),
        printable: count.printable,
        waiting: count.waiting,
        waitingSymbols: count.waitingSymbols,
      };
    })
    // مادة بعدد صفر بتفضل ظاهرة «قريبًا» بدل ما تختفي: رياضيات هي المادة اللي
    // بتعرّف علمي رياضة، وإخفاؤها بيخلي الطالب يفتكر شعبته ناقصة. العدد بيقول
    // الحقيقة، والحالة بتقول إنها جاية.
    ;
}

/** مسار الطالب الحالي، أو null لو لسه مختارش. */
export async function studentTrackFor(userId: string): Promise<StudentTrackContext> {
  const profile = await profileOf(userId);
  if (!profile.track_id) {
    return { trackId: null, trackName: null, gradeId: profile.grade_id, subjects: [] };
  }
  const admin = createAdminClient();
  const { data: track } = await admin
    .from("education_tracks")
    .select("name")
    .eq("id", profile.track_id)
    .maybeSingle<{ name: string }>();
  // نفس حساب الكويز بالحرف: البوابة على إيميل صاحب الحساب، والفشل بيقفل.
  const callerEmail = await admin.auth.admin
    .getUserById(userId)
    .then((result) => result.data.user?.email ?? null)
    .catch(() => null);
  return {
    trackId: profile.track_id,
    trackName: track?.name ?? null,
    gradeId: profile.grade_id,
    subjects: await subjectsForTrack(profile.track_id, canReadBooks(callerEmail)),
  };
}

/** هل المادة دي من مواد مسار الطالب؟ الحارس اللي بيمنع الطلب المباشر. */
export async function subjectAllowedForStudent(
  userId: string,
  subjectName: string
): Promise<{ allowed: boolean; trackId: string | null; subjectId: string | null }> {
  const profile = await profileOf(userId);
  if (!profile.track_id) return { allowed: false, trackId: null, subjectId: null };
  const admin = createAdminClient();
  const { data: subject } = await admin
    .from("subjects")
    .select("id, name")
    .eq("name", subjectName)
    .eq("is_active", true)
    .maybeSingle<{ id: string; name: string }>();
  if (!subject) return { allowed: false, trackId: profile.track_id, subjectId: null };
  const { data: link } = await admin
    .from("subject_grades")
    .select("subject_id")
    .eq("track_id", profile.track_id)
    .eq("subject_id", subject.id)
    .maybeSingle<{ subject_id: string }>();
  return { allowed: Boolean(link), trackId: profile.track_id, subjectId: subject.id };
}
