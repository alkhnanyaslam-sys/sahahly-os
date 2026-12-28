import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { parallelPages } from "@/lib/perf-cache";
import { MINISTRY_SOURCE_BOOK, PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";
import {
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";

export interface MinistryCountRow {
  subject: string;
  count: number;
  grade: number | null;
  system: string | null;
  track: string | null;
}

/**
 * أعداد أسئلة الوزارة لكل مادة لصفحة «تدريب على أسئلة الوزارة».
 *
 * نفس بوابة الـAPI بالحرف: لو الاتنين اختلفوا، الصفحة هتقول صفر والـAPI
 * هيرجع أسئلة، أو العكس. المسح كان متسلسلًا وبيوقف بصمت عند خطأ صفحة
 * فيخزن/يعرض عددًا ناقصًا؛ دلوقتي صفحات متوازية، فشل صريح، وData Cache
 * ٣٠ دقيقة مشترك بين كل الـinstances.
 */
async function loadMinistryCounts(): Promise<MinistryCountRow[]> {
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
    grade: number | null;
    system: string | null;
    track: string | null;
    first_figure: unknown;
    needs_figure?: boolean | null;
  }>(totalPages, 6, async (pageIndex) => {
    const from = pageIndex * 1000;
    // أول عنصر بس من figures: الحكم محتاج «فيه شكل ولا لأ» مش الشكل نفسه،
    // وجلب JSON الأشكال كامل لكل صف كان بيضخّم المسح بلا داعي.
    const page = await buildQuery("subject, grade, system, track, needs_figure, first_figure:figures->0")
      .order("id", { ascending: true })
      .range(from, from + 999)
      .abortSignal(AbortSignal.timeout(20000));
    if (page.error || !page.data) {
      throw new Error("ministry counts: page query failed", {
        cause: page.error ?? undefined,
      });
    }
    return page.data as {
      subject: string;
      grade: number | null;
      system: string | null;
      track: string | null;
      first_figure: unknown;
      needs_figure?: boolean | null;
    }[];
  });

  // نفس قاعدة الـAPI: الصف يتشال بس لو محتاج شكل ومفيش شكل مرفوع.
  const counts = new Map<string, MinistryCountRow>();
  for (const row of data) {
    if (row.needs_figure === true && !row.first_figure) continue;
    const key = `${row.subject}\u0000${row.grade ?? ""}\u0000${row.system ?? ""}\u0000${row.track ?? ""}`;
    const current =
      counts.get(key) ??
      { subject: row.subject, count: 0, grade: row.grade ?? null, system: row.system ?? null, track: row.track ?? null };
    current.count += 1;
    counts.set(key, current);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

async function loadMinistryCountsCached(): Promise<MinistryCountRow[]> {
  const admin = createAdminClient();
  type CacheRow = {
    subject: string;
    count: number;
    grade?: number | null;
    system?: string | null;
    track?: string | null;
  };
  // كاش ببُعد الصف من هجرة 062؛ قبلها الشكل القديم كله تالتة (null).
  const graded = await admin
    .from("ministry_counts_cache" as never)
    .select("subject, count, grade, system, track")
    .order("count", { ascending: false })
    .abortSignal(AbortSignal.timeout(5000));
  if (!graded.error && graded.data && graded.data.length > 0) {
    return (graded.data as unknown as CacheRow[]).map((row) => ({
      subject: row.subject,
      count: Number(row.count),
      grade: row.grade ?? null,
      system: row.system ?? null,
      track: row.track ?? null,
    }));
  }
  if (graded.error) {
    const legacy = await admin
      .from("ministry_counts_cache" as never)
      .select("subject, count")
      .order("count", { ascending: false })
      .abortSignal(AbortSignal.timeout(5000));
    if (!legacy.error && legacy.data && legacy.data.length > 0) {
      return (legacy.data as unknown as CacheRow[]).map((row) => ({
        subject: row.subject,
        count: Number(row.count),
        grade: null,
        system: null,
        track: null,
      }));
    }
  }
  return loadMinistryCounts();
}

const cachedMinistryCounts = unstable_cache(loadMinistryCountsCached, ["ministry-counts-v3"], {
  revalidate: 1800,
  tags: ["ministry-counts"],
});

/**
 * أعداد الوزارة لطالب بعينه (أو الزائر = تالتة القديمة): التجميع
 * من صفوف الكاش اللي من منهجه بس، فعدّاد أولى ما بيجمعش تالتة.
 */
export async function ministryCounts(
  scope: StudentGradeScope = { grade: 3, system: "general", track: null }
): Promise<{ subject: string; count: number }[]> {
  const rows = await cachedMinistryCounts();
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!rowVisibleToScope(row, scope)) continue;
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + row.count);
  }
  return [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);
}
