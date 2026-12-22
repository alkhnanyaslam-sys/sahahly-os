import type { SupabaseClient } from "@supabase/supabase-js";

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
