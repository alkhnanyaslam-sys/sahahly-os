import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { parallelPages } from "@/lib/perf-cache";
import { MINISTRY_SOURCE_BOOK, PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";

/**
 * أعداد أسئلة الوزارة لكل مادة لصفحة «تدريب على أسئلة الوزارة».
 *
 * نفس بوابة الـAPI بالحرف: لو الاتنين اختلفوا، الصفحة هتقول صفر والـAPI
 * هيرجع أسئلة، أو العكس. المسح كان متسلسلًا وبيوقف بصمت عند خطأ صفحة
 * فيخزن/يعرض عددًا ناقصًا؛ دلوقتي صفحات متوازية، فشل صريح، وData Cache
 * ٣٠ دقيقة مشترك بين كل الـinstances.
 */
async function loadMinistryCounts(): Promise<{ subject: string; count: number }[]> {
  const admin = createAdminClient();
  const buildQuery = (select: string, head = false) =>
    admin
      .from("question_bank")
      .select(select, head ? { count: "exact", head: true } : undefined)
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      .like("source_book", `${MINISTRY_SOURCE_BOOK}%`);

  const { count: total, error: countError } = await buildQuery("id", true).abortSignal(
    AbortSignal.timeout(15000)
  );
  if (countError || typeof total !== "number") {
    throw new Error("ministry counts: count query failed", {
      cause: countError ?? undefined,
    });
  }
  const totalPages = Math.max(1, Math.ceil(total / 1000));
  const data = await parallelPages<{
    subject: string;
    first_figure: unknown;
    needs_figure?: boolean | null;
  }>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * 1000;
    // أول عنصر بس من figures: الحكم محتاج «فيه شكل ولا لأ» مش الشكل نفسه،
    // وجلب JSON الأشكال كامل لكل صف كان بيضخّم المسح بلا داعي.
    const page = await buildQuery("subject, needs_figure, first_figure:figures->0")
      .order("id", { ascending: true })
      .range(from, from + 999)
      .abortSignal(AbortSignal.timeout(20000));
    if (page.error || !page.data) {
      throw new Error("ministry counts: page query failed", {
        cause: page.error ?? undefined,
      });
    }
    return page.data as { subject: string; first_figure: unknown; needs_figure?: boolean | null }[];
  });

  // نفس قاعدة الـAPI: الصف يتشال بس لو محتاج شكل ومفيش شكل مرفوع.
  const counts = new Map<string, number>();
  for (const row of data) {
    if (row.needs_figure === true && !row.first_figure) continue;
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);
}

async function loadMinistryCountsCached(): Promise<{ subject: string; count: number }[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ministry_counts_cache" as never)
    .select("subject, count")
    .order("count", { ascending: false })
    .abortSignal(AbortSignal.timeout(5000));
  if (!error && data && data.length > 0) {
    return (data as unknown as { subject: string; count: number }[]).map((row) => ({
      subject: row.subject,
      count: Number(row.count),
    }));
  }
  return loadMinistryCounts();
}

export const ministryCounts = unstable_cache(loadMinistryCountsCached, ["ministry-counts-v2"], {
  revalidate: 1800,
  tags: ["ministry-counts"],
});
