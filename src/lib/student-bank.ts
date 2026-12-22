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

/** كل صفوف المادة اللي مسموح للطالب يشوفها، بنفس ترتيب العدّاد. */
export async function bankRows(subject: string): Promise<BankRow[]> {
  const admin = createAdminClient();
  const gateOpen = canReadBooks(await callerEmail());
  const hidden = await hiddenSourceBooks(admin);

  let query = admin
    .from("question_bank")
    .select(BANK_COLUMNS)
    .eq("subject", subject)
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
    .or("model_answer.not.is.null,parts.not.is.null")
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or("preferred.is.null,preferred.eq.true")
    .or(
      hidden.length > 0
        ? `source_book.is.null,source_book.not.in.${inList(hidden)}`
        : "source_book.not.is.null,source_book.is.null"
    );

  // نفس بوابة الكتب اللي الكويز بيسألها: الافتراضي مقفول، والغياب مش فتح.
  if (!gateOpen) query = query.like("source_book", `${MINISTRY_SOURCE_BOOK}%`);

  // ترتيب ثابت قبل الصفحات، زي عدّاد البوابة بالحرف — من غيره الصفوف تتكرر.
  const { data, error } = await query.order("id", { ascending: true }).limit(4000);
  if (error || !data) return [];
  // فلتر اللغة: سكربت البوابة بيشيل أي صف لغته مش لغة المادة (`scripts-gate2.ts`
  // سطر ٢٥)، وبدونه قسم الأحياء بيعرض أسئلة بالإنجليزي. أول صف ظهر في الإنتاج
  // كان «Study the figure…» تحت الأحياء — ده اللي كشف النقص.
  const wanted = contentLanguageOf(subject);
  return (data as unknown as BankRow[])
    .filter((row) => !row.language || row.language === wanted)
    .filter((row) => quizShaped(row) && isPrintable(row as unknown as BankQuestion, true).ok);
}
