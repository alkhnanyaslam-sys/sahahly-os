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
    figures: unknown;
    needs_figure?: boolean | null;
  }>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * 1000;
    const page = await buildQuery("subject, figures, needs_figure")
      .order("id", { ascending: true })
      .range(from, from + 999)
      .abortSignal(AbortSignal.timeout(20000));
    if (page.error || !page.data) {
      throw new Error("ministry counts: page query failed", {
        cause: page.error ?? undefined,
      });
    }
    return page.data as { subject: string; figures: unknown; needs_figure?: boolean | null }[];
  });

  // نفس قاعدة الـAPI: الصف يتشال بس لو محتاج شكل ومفيش شكل مرفوع.
  const counts = new Map<string, number>();
  for (const row of data) {
    const figureCount = Array.isArray(row.figures) ? row.figures.length : 0;
    if (row.needs_figure === true && figureCount === 0) continue;
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);
}

export const ministryCounts = unstable_cache(loadMinistryCounts, ["ministry-counts-v1"], {
  revalidate: 1800,
  tags: ["ministry-counts"],
});
