/**
 * بوابة الكتب التجارية.
 *
 * قرار صاحب المشروع (21 ديسمبر، 06:09): أوراق الوزارة مفتوحة للكل من غير
 * تسجيل وقابلة للفهرسة، والكتب التجارية **مش للعامة** — حسابه هو بس.
 *
 * القيمة في `BOOKS_GATE` عشان تتغيّر من غير نشر تاني:
 *   "owner"      — حسابه هو بس (alkhnanyaslam@gmail.com). ده الافتراضي.
 *   "registered" — أي حد عامل حساب.
 *
 * الافتراضي `owner` عن قصد: لو المتغير مش متسجل في البيئة، البوابة تقفل مش
 * تتفتح. البوابة اللي بتفتح لوحدها لما الإعداد يغيب هي أسوأ من مفيش بوابة.
 */
import { OWNER_EMAIL } from "@/lib/owner-email";

export type BooksGate = "registered" | "owner";

export function booksGate(): BooksGate {
  const raw = (process.env.BOOKS_GATE ?? "").trim().toLowerCase();
  return raw === "registered" ? "registered" : "owner";
}

/**
 * هل الحساب ده يشوف أسئلة الكتب التجارية؟
 *
 * «لا» هنا مش معناها وزارة بس: الطالب العادي يشوف كمان الأصلي الداخلي
 * والمرخّص الموثّق — الحكم ده في `lib/source-books`
 * (`sourceAllowedForStudent`)، والدالة دي بتجاوب على التجاري بس.
 */
export function canReadBooks(email: string | null | undefined): boolean {
  if (booksGate() === "registered") return Boolean(email && email.trim());
  const value = (email ?? "").trim().toLowerCase();
  return value !== "" && value === OWNER_EMAIL.trim().toLowerCase();
}
