import { createAdminClient } from "@/lib/supabase/server";

/**
 * عدد الأسئلة اللي على الصفحة الرئيسية — لايف من البنك، مش رقم مكتوب بالإيد.
 *
 * قرار صاحب المشروع (٢١ ديسمبر ٢٠٢٦): «حدّث المنصة بعدد الأسئلة الكلي اللي
 * معانا، وأي سؤال يتعلم جديد يتضاف في وقته.» فالرقم بقى `count(*)` على
 * `question_bank` — الكلي، مش عدد اللي ظاهر للطالب.
 *
 * الرقم مش بيتحسب على كل طلب: الكاش هنا ٦٠ ثانية. ولو الاستعلام فشل (شبكة أو
 * timeout) الصفحة ما تقعش — بترجع آخر رقم معروف، ولو مفيش، الرقم الاحتياطي.
 */

const TTL_MS = 600_000;

/** آخر رقم مقيس يدويًا، بيستخدم بس لو أول استعلام فشل. */
export const QUESTION_COUNT_FALLBACK = 120318;

let cache: { count: number; at: number } | null = null;

export async function publishedQuestionCount(): Promise<number> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.count;
  try {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("question_bank")
      .select("id", { count: "exact", head: true })
      .abortSignal(AbortSignal.timeout(4000));
    if (error || typeof count !== "number" || count <= 0) {
      return cache?.count ?? QUESTION_COUNT_FALLBACK;
    }
    cache = { count, at: now };
    return count;
  } catch {
    return cache?.count ?? QUESTION_COUNT_FALLBACK;
  }
}
