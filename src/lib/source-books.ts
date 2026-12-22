import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * كتب المصدر اللي اتقفلت من الخدمة.
 *
 * البنك مبني من كتب مدرسية تجارية ليها ناشرين، ومن امتحانات الوزارة. ده مش
 * سؤال دقة، ده سؤال حق: مطابقة الطبعة وتأكيد المفتاح بتثبت إن الصف صح، ومبتديش
 * حق إعادة البيع. فالاختيار بيتحط في صف واحد لكل كتاب (`source_books.serving`)،
 * ولما يتقفل الكتاب صفوفه بتخرج من كل مخرج للطالب والمدرس ومن عدّاد الطبع —
 * من غير حذف ومن غير لمس الصفوف نفسها. رجّع الكتاب يرجّع صفوفه.
 *
 * **Fail-closed** (تدقيق 22 ديسمبر 2026): قبل كده أي خطأ في قراءة الجدول كان
 * بيرجع قائمة فارغة، والقائمة الفارغة عند كل المستدعين معناها «مفيش كتاب
 * مقفول» — يعني عطل لحظي في القاعدة كان بيفتح البوابة على كل الكتب المقفولة.
 * دلوقتي الخطأ بيرمي `SourceBooksGateError` والمستدعي بيقفل المخرج:
 * - ورقة المدرس (`teacher/bank/paper`): الـtry الموجود أصلًا بيرجع 500 عربي.
 * - بنك الطالب وكويز الطالب: تغليف صريح بيرجع 503 عربي.
 * - عدّاد مواد الطالب (`student-track`): الخطأ بيطلع لحد خطأ قسم الطالب
 *   (`student/error.tsx`) بزر إعادة محاولة — عدّاد صفر كاذب كان هيخفي مواد
 *   موجودة فعلًا، والصفحة الصريحة أصدق.
 * القائمة الفارغة بقت معناها واحد بس: اتقرا الجدول فعلًا ومفيش كتاب مقفول.
 */
export class SourceBooksGateError extends Error {
  constructor(cause?: unknown) {
    super("source_books gate read failed");
    this.name = "SourceBooksGateError";
    if (cause !== undefined) this.cause = cause;
  }
}

export async function hiddenSourceBooks(admin: SupabaseClient): Promise<string[]> {
  const { data, error } = await admin.from("source_books").select("name").eq("serving", false);
  if (error || !data) throw new SourceBooksGateError(error ?? undefined);
  return (data as { name: string }[]).map((row) => row.name).filter(Boolean);
}

/** شرط PostgREST جاهز للاستخدام: `.not("source_book", "in", inList(books))`. */
export function inList(names: string[]): string {
  return `(${names.map((name) => `"${name.replace(/"/g, '\\"')}"`).join(",")})`;
}

/**
 * بوابة خدمة الطالب العادي (إصلاح 22 ديسمبر 2026).
 *
 * قبل الإصلاح كان الطالب العادي (بوابة الكتب مقفولة عليه) محصورًا في
 * `source_book` يبدأ بـ«وزارة التربية والتعليم» بس، فالأسئلة الأصلية
 * الداخلية (`source_book='داخلي'`، `kind='internal'`) ماكانتش بتوصل له
 * أصلًا مهما كانت سليمة — أثر أي دفعة داخلية في عدّاده كان صفر.
 *
 * القاعدة دلوقتي، من سجل `source_books` نفسه مش من تخمين الاسم:
 * الطالب العادي يشوف بس المصادر الموثّقة المسموحة و`serving=true`:
 *   - وزاري رسمي (`kind='ministry'` أو `license_status='ministry_official'`
 *     أو الاسم يبدأ ببادئة الوزارة — الصيغتين المخزّنتين في البنك)،
 *   - أصلي داخلي (`kind='internal'` أو `license_status='internal'` أو
 *     الاسم «داخلي» بالحرف)،
 *   - منشور بترخيص موثّق (`license_status='licensed'` أو قيم مفتوحة
 *     موثّقة مستقبلًا زي `open_licensed`/`public_domain`).
 * التجاري `license_status='unknown'` (أو `unlicensed`) يفضل محجوب عن
 * الطالب العادي، و`serving=false` يقفل أي مصدر على الكل، وصف بلا
 * `source_book` أصلًا مصدره مجهول فبيفضل بره للطالب العادي.
 *
 * الحكم ده مصدر حقيقة واحد: عدّاد المواد وبنك الطالب (قائمة + كشف إجابة)
 * والكويز وfigure-viewer كلهم بيستخدموا `studentSourceGate` +
 * `sourceAllowedForStudent` + `regularStudentSourceFilter` من هنا، فمفيش
 * سطح بيفتح باب ورا التاني. «تدريب على أسئلة الوزارة» استثناء مقصود:
 * عنوانه وعد وزاري، فبيفضل وزاري بس.
 *
 * المالك/`BOOKS_GATE=registered` سلوكهم زي ما هو: بوابة الكتب المفتوحة
 * تشوف كل اللي مش مقفول `serving=false` (بما فيه صف بلا مصدر).
 */

/** بادئة مصدر الوزارة المخزّنة في `question_bank.source_book`. */
export const MINISTRY_SOURCE_BOOK = "وزارة التربية والتعليم";

/** اسم المصدر الداخلي الأصلي المخزّن في البنك. */
export const INTERNAL_SOURCE_BOOK = "داخلي";

export interface SourceBookGateRow {
  name: string;
  kind?: string | null;
  serving?: boolean | null;
  license_status?: string | null;
}

export interface StudentSourceGate {
  /** كتب `serving=false`: مقفولة على الكل، مالك وطالب عادي. */
  hidden: string[];
  /** أسماء المصادر الموثّقة المسموحة للطالب العادي (وزاري/داخلي/مرخّص). */
  regularAllowed: string[];
}

const DOCUMENTED_LICENSE_STATUSES = new Set([
  "licensed",
  "ministry_official",
  "internal",
  "open_licensed",
  "public_domain",
]);

function normalized(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/** هل الاسم نفسه مصدر وزاري بالبادئة المخزّنة؟ */
export function isMinistrySourceName(name: string | null | undefined): boolean {
  if (!name) return false;
  return name.trim().startsWith(MINISTRY_SOURCE_BOOK);
}

/**
 * هل صف `source_books` ده مصدر موثّق مسموح للطالب العادي؟
 *
 * `serving` لازم يكون `true` صراحة للمصادر الداخلية/المرخّصة/المصنّفة —
 * الغياب مش فتح. الاستثناء الوحيد: كتاب وزاري بالاسم و`serving` مش
 * `false`، لأن ده كان سلوك البوابة قبل الإصلاح (بادئة الوزارة كانت
 * بتعدّي من غير ما تبص على `serving` إلا لو مقفول)، وكسره كان هيخفي
 * أسئلة وزارة شغالة فعلًا لو صفها ناقص قيمة.
 */
export function isDocumentedAllowedSourceBook(row: SourceBookGateRow): boolean {
  const name = (row.name ?? "").trim();
  if (!name) return false;
  if (row.serving === false) return false;
  const kind = normalized(row.kind);
  const license = normalized(row.license_status);
  // «معروف إنه بلا حق خدمة» يقفل مهما كان التصنيف التاني.
  if (license === "unlicensed") return false;
  const ministryByName = isMinistrySourceName(name);
  if (ministryByName) return true;
  if (row.serving !== true) return false;
  if (kind === "internal" || kind === "ministry" || kind === "official") return true;
  if (DOCUMENTED_LICENSE_STATUSES.has(license)) return true;
  if (name === INTERNAL_SOURCE_BOOK) return true;
  return false;
}

/** يبني بوابة الطالب من صفوف `source_books` (دالة نقية قابلة للاختبار). */
export function buildStudentSourceGate(rows: SourceBookGateRow[]): StudentSourceGate {
  const hidden: string[] = [];
  const regularAllowed: string[] = [];
  for (const row of rows) {
    const name = (row.name ?? "").trim();
    if (!name) continue;
    if (row.serving === false) {
      if (!hidden.includes(name)) hidden.push(name);
      continue;
    }
    if (isDocumentedAllowedSourceBook(row) && !regularAllowed.includes(name)) {
      regularAllowed.push(name);
    }
  }
  return { hidden, regularAllowed };
}

/**
 * الحكم الواحد على صف بنك: هل مصدره ظاهر لصاحب الجلسة دي؟
 * `bookGateOpen` = نتيجة `canReadBooks` (مالك، أو `BOOKS_GATE=registered`).
 * الصفوف الـheld مش شغل الدالة دي — دي بوابة مصدر بس، وحالة الإجابة
 * بيحكمها `isPrintable` + `PRINTABLE_ANSWER_STATUSES` في كل سطح.
 */
export function sourceAllowedForStudent(
  sourceBook: string | null | undefined,
  gate: StudentSourceGate,
  bookGateOpen: boolean
): boolean {
  const name = (sourceBook ?? "").trim();
  if (name && gate.hidden.includes(name)) return false;
  if (bookGateOpen) return true;
  if (!name) return false;
  if (gate.regularAllowed.includes(name)) return true;
  // مصدر وزاري لسه مش متسجل في source_books: البادئة الرسمية كانت هي
  // الحكم قبل الإصلاح، ولسه كافية للوزاري بس — مش لأي اسم تاني.
  return isMinistrySourceName(name);
}

/**
 * شرط PostgREST جاهز لـ`.or(...)` بيجيب صفوف الطالب العادي من القاعدة
 * نفسها (مش ترشيح بعد حد `limit` يزوّر البركة): المصادر الموثّقة
 * المسجّلة بالاسم، زائد بادئة الوزارة لأي صف وزاري غير مسجّل لسه.
 * كل سطح بيعيد فحص `sourceAllowedForStudent` على الصفوف الراجعة برضه،
 * فالشرط ده ترشيح قاعدة مش الحكم الأخير.
 */
export function regularStudentSourceFilter(gate: StudentSourceGate): string {
  const parts: string[] = [];
  if (gate.regularAllowed.length > 0) {
    parts.push(`source_book.in.${inList(gate.regularAllowed)}`);
  }
  parts.push(`source_book.like."${MINISTRY_SOURCE_BOOK}%"`);
  return parts.join(",");
}

/**
 * يقرا سجل المصادر كله ويبني بوابة الطالب. Fail-closed زي
 * `hiddenSourceBooks`: فشل القراءة بيرمي والمستدعي بيقفل المخرج.
 *
 * عمود `license_status` اتضاف بـmigration 22 ديسمبر؛ بيئة لسه ماطبّقتهوش
 * القراءة الأولى بتقع، فبنعيد من غيره: الوزاري والداخلي بيتصنّفوا من
 * `kind`/الاسم، والمرخّص بالحالة بس بيبقى محجوب لحد ما العمود يوصل —
 * اتجاه القفل، مش الفتح.
 */
async function loadStudentSourceGate(): Promise<StudentSourceGate> {
  const admin = createAdminClient();
  const first = await admin
    .from("source_books")
    .select("name, kind, serving, license_status")
    .abortSignal(AbortSignal.timeout(5000));
  if (!first.error && first.data) {
    return buildStudentSourceGate(first.data as unknown as SourceBookGateRow[]);
  }
  const retry = await admin
    .from("source_books")
    .select("name, kind, serving")
    .abortSignal(AbortSignal.timeout(5000));
  if (retry.error || !retry.data) {
    throw new SourceBooksGateError(retry.error ?? first.error ?? undefined);
  }
  return buildStudentSourceGate(retry.data as unknown as SourceBookGateRow[]);
}

// البوابة بتتسأل في كل طلب بنك/كويز/عدّاد، وجدولها صغير ونادر التغيير:
// Data Cache ٣٠ ثانية بيمنع استعلام حي في كل طلب، وإغلاق كتاب من المالك
// بيبان في حدود ٣٠ ثانية. الفشل بيرمي ومابيتخزنش (fail-closed زي ما هو).
const cachedStudentSourceGate = unstable_cache(
  loadStudentSourceGate,
  ["student-source-gate-v1"],
  { revalidate: 30, tags: ["student-source-gate"] }
);

export async function studentSourceGate(
  // العميل بيتمرر تاريخيًا من المستدعين؛ القراءة نفسها من عميل إداري داخلي
  // عشان الكاش يبقى مشترك. التوقيع ثابت عشان المستدعين مايتغيروش.
  _admin?: SupabaseClient
): Promise<StudentSourceGate> {
  void _admin;
  return cachedStudentSourceGate();
}
