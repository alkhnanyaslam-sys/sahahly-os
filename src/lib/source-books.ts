import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * كتب المصدر اللي اتقفلت من الخدمة.
 *
 * البنك مبني من كتب مدرسية تجارية ليها ناشرين، ومن امتحانات الوزارة. ده مش
 * سؤال دقة، ده سؤال حق: مطابقة الطبعة وتأكيد المفتاح بتثبت إن الصف صح، ومبتديش
 * حق إعادة البيع. فالاختيار بيتحط في صف واحد لكل كتاب (`source_books.serving`)،
 * ولما يتقفل الكتاب صفوفه بتخرج من كل مخرج للطالب والمدرس ومن عدّاد الطبع —
 * من غير حذف ومن غير لمس الصفوف نفسها. رجّع الكتاب يرجّع صفوفه.
 */
export async function hiddenSourceBooks(admin: SupabaseClient): Promise<string[]> {
  const { data, error } = await admin.from("source_books").select("name").eq("serving", false);
  if (error || !data) return [];
  return (data as { name: string }[]).map((row) => row.name).filter(Boolean);
}

/** شرط PostgREST جاهز للاستخدام: `.not("source_book", "in", inList(books))`. */
export function inList(names: string[]): string {
  return `(${names.map((name) => `"${name.replace(/"/g, '\\"')}"`).join(",")})`;
}
