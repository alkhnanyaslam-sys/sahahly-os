import { createAdminClient } from "@/lib/supabase/server";
import { getStudentContext } from "@/lib/student-auth";
import { canReadBooks } from "@/lib/books-gate";
import { hiddenSourceBooks, inList } from "@/lib/source-books";
import {
  MINISTRY_SOURCE_BOOK,
  PRINTABLE_ANSWER_STATUSES,
  contentLanguageOf,
} from "@/lib/student-track";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * «بنك الأسئلة» للطالب — نفس الفلتر لمكانين.
 *
 * القاعدة اللي بتحكم الملف ده: **نفس شروط البوابة بالحرف**. أي صف مش ظاهر
 * للطالب في الكويز مش بيظهر في قائمة الفصول ولا في التصفّح. الشرط مش مكتوب
 * هنا — بيتنفّذ بـ`isPrintable` ونفس سلسلة الفلاتر اللي في
 * `printableCountsBySubject`، عشان مايبقاش فيه استعلام تاني بيفتح باب ورا الحجب.
 *
 * الملف كان جوه `api/student/bank/route.ts`؛ اتفصل لما بقى للمادة أكتر من
 * شاشة (الفصول، والتصفّح) وعشان الشاشتين ما يختلفوش في شرط واحد.
 */

export interface BankRow {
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
  lesson_key?: string | null;
}

export const BANK_COLUMNS =
  "id, subject, language, question, options, options_latex, figures, has_figure, needs_figure, answer_status, model_answer, parts, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book, lesson_key";

export function stringsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * نفس الفلتر اللي الكويز بيسأله قبل `isPrintable`: صف بأجزاء أو مفتاح مش رقمي
 * أو أقل من اختيارين مش سؤال اختيار من متعدد، ومكانه مش هنا.
 */
export function quizShaped(row: BankRow): boolean {
  const options = stringsOf(row.options);
  return (
    options.length >= 2 &&
    typeof row.correct_index === "number" &&
    !(Array.isArray(row.parts) && row.parts.length > 0)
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

/**
 * كل صفوف المادة اللي مسموح للطالب يشوفها، بنفس ترتيب العدّاد.
 *
 * السقف اللي كان هنا (`.limit(4000)`) كان مضلّل: PostgREST بيرجّع ١٠٠٠ صف
 * كحد أقصى للاستعلام الواحد (content-range: 0-999/2439)، فالاستعلام كان
 * بياخد أول ١٠٠٠ صف بالترتيب والفلترة في الذاكرة بتشتغل عليهم بس. النتيجة:
 * مادة عندها ٢٤٥٧ صف قابل للعرض كانت بتعرض ٨٧٩ — مش لأن الباقي مرفوض،
 * لأن `id` بتاعه أعلى. الحل: صفحات بـ`range` لحد آخر صف، واللغة بتتفلتر في
 * القاعدة مش في الذاكرة.
 */
const PAGE_SIZE = 1000;
/** ٤٠ صفحة = ٤٠ ألف صف. أكبر مادة في البنك ٣ آلاف، فالحد شبكة أمان مش سقف عمل. */
const MAX_PAGES = 40;

function bankQuery(
  admin: SupabaseClient<Database>,
  subject: string | null,
  gateOpen: boolean,
  hidden: string[],
  wanted: string | null
) {
  let query = admin
    .from("question_bank")
    .select(BANK_COLUMNS)
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
    .or("model_answer.not.is.null,parts.not.is.null")
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or("preferred.is.null,preferred.eq.true")
    // حجب مكتوب في القاعدة لازم يتحجب بالحقل اللي بيعبّر عنه، مش بصدفة إن
    // `row_state` فاضي. صف عليه `hold_reason` معناه إن حد حجبه وقال ليه.
    .is("hold_reason", null)
    // فلتر اللغة في القاعدة: الصف بلا لغة مسموح، وغير كده لازم يطابق لغة المادة.

    .or(
      hidden.length > 0
        ? `source_book.is.null,source_book.not.in.${inList(hidden)}`
        : "source_book.not.is.null,source_book.is.null"
    );

  if (subject) query = query.eq("subject", subject);
  // فلتر اللغة في القاعدة لما بنسأل عن مادة واحدة. للعدّاد عبر كل المواد
  // الفلتر بيتطبق في الذاكرة لكل صف بلغة مادته.
  if (wanted) query = query.or(`language.is.null,language.eq.${wanted}`);
  // نفس بوابة الكتب اللي الكويز بيسألها: الافتراضي مقفول، والغياب مش فتح.
  if (!gateOpen) query = query.like("source_book", `${MINISTRY_SOURCE_BOOK}%`);
  return query;
}

export async function bankRows(subject: string): Promise<BankRow[]> {
  const admin = createAdminClient();
  const gateOpen = canReadBooks(await callerEmail());
  const hidden = await hiddenSourceBooks(admin);
  const wanted = contentLanguageOf(subject);

  const all: BankRow[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await bankQuery(admin, subject, gateOpen, hidden, wanted)
      .order("id", { ascending: true })
      .range(from, to);
    if (error || !data) break;
    all.push(...(data as unknown as BankRow[]));
    if (data.length < PAGE_SIZE) break;
  }

  return all
    .filter((row) => !row.language || row.language === wanted)
    .filter((row) => quizShaped(row) && isPrintable(row as unknown as BankQuestion, true).ok);
}

/**
 * عدّاد المواد — نفس `bankRows` بالحرف، مرة واحدة لكل الصفحة.
 *
 * الكارت والتصفح كانوا مصدرين مختلفين: الكارت بيجمع لغات المادة، والتصفح
 * بيفلتر على لغة واحدة، فكارت «الكيمياء ٢١٩٦» كان بيفتح على ١٥٩٤. الحل مش
 * توحيد الأرقام — الحل إن العدّاد بيمرّر كل صف على نفس `quizShaped` و
 * `isPrintable` اللي التصفح بيمرّرها، فالرقمين بيتساووا بالبناء مش بالاتفاق.
 */
export async function bankCountsBySubject(): Promise<Map<string, number>> {
  const admin = createAdminClient();
  const gateOpen = canReadBooks(await callerEmail());
  const hidden = await hiddenSourceBooks(admin);
  const counts = new Map<string, number>();

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await bankQuery(admin, null, gateOpen, hidden, null)
      .order("id", { ascending: true })
      .range(from, to);
    if (error || !data) break;
    for (const row of data as unknown as BankRow[]) {
      if (!row.subject) continue;
      const wanted = contentLanguageOf(row.subject);
      if (row.language && row.language !== wanted) continue;
      if (!quizShaped(row)) continue;
      if (!isPrintable(row as unknown as BankQuestion, true).ok) continue;
      counts.set(row.subject, (counts.get(row.subject) ?? 0) + 1);
    }
    if (data.length < PAGE_SIZE) break;
  }
  return counts;
}
