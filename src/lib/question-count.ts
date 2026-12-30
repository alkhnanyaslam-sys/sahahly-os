import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * مصدر عدد أسئلة البنك الظاهر الواحد.
 *
 * قرار صاحب المشروع: الرقم الظاهر هو العدد الحالي ويتحدث أول بأول،
 * مش رقم ثابت مكتوب بالإيد.
 * العدّ مباشر من `question_bank` نفسه بعدّ head فقط، ومخزّن
 * 60 ثانية بوسم واحد: كل الشاشات تشوف نفس الرقم، والرقم يتجدد
 * كل دقيقة من غير عدّ تقيل مع كل زيارة.
 *
 * لو العدّ المباشر فشل، البديل مجموع عدّادات القابل للخدمة
 * للطالب العادي من `printable_counts_cache` — رقم حقيقي أقدم
 * شوية، مش رقم ثابت مخترع. ولو الاتنين فشلوا نرجع null
 * والمستدعي يعرض من غير رقم بدل رقم كدّاب.
 */
export const QUESTION_COUNT_TAG = "question-count";

export interface LiveQuestionCount {
  /** إجمالي أسئلة البنك المخزنة حاليًا. */
  total: number;
  /** وقت القياس (ISO) — للعرض/التدقيق عند الحاجة. */
  measuredAt: string;
  /** direct = عدّ مباشر، cache = بديل عدّادات القابل للخدمة. */
  source: "direct" | "cache";
}

let lastGoodCount: LiveQuestionCount | null = null;

async function fetchLiveQuestionCount(): Promise<LiveQuestionCount | null> {
  const admin = createAdminClient();
  try {
    const { count, error } = await admin
      .from("question_bank" as never)
      .select("id", { count: "exact", head: true })
      .abortSignal(AbortSignal.timeout(2_000));
    if (!error && typeof count === "number" && count > 0) {
      lastGoodCount = { total: count, measuredAt: new Date().toISOString(), source: "direct" };
      return lastGoodCount;
    }
  } catch {
    // آخر عدد مباشر معروف أسرع وأصدق من استعلام بديل تاني وقت التشبع.
    if (lastGoodCount) return lastGoodCount;
  }
  if (lastGoodCount) return lastGoodCount;
  try {
    const { data, error } = await admin
      .from("printable_counts_cache" as never)
      .select("printable, computed_at")
      .eq("gate_open", false)
      .abortSignal(AbortSignal.timeout(2_000));
    const rows = (data ?? []) as unknown as { printable: number; computed_at: string }[];
    const total = rows.reduce((sum, row) => sum + (Number(row.printable) || 0), 0);
    if (!error && total > 0) {
      const measuredAt =
        rows.reduce<string | null>(
          (latest, row) => (!latest || row.computed_at > latest ? row.computed_at : latest),
          null
        ) ?? new Date().toISOString();
      return { total, measuredAt, source: "cache" };
    }
  } catch {
    // مفيش رقم صادق متاح لحظيًا.
  }
  return null;
}

const cachedLiveQuestionCount = unstable_cache(fetchLiveQuestionCount, ["live-question-count-v1"], {
  revalidate: 60,
  tags: [QUESTION_COUNT_TAG],
});

/** عدد أسئلة البنك الحالي بالتفصيل — أو null لو القاعدة مش متاحة لحظيًا. */
export async function liveQuestionCount(): Promise<LiveQuestionCount | null> {
  try {
    return await cachedLiveQuestionCount();
  } catch {
    return null;
  }
}

/** الرقم بس، للشاشات اللي بتعرض عدّاد. */
export async function publishedQuestionCount(): Promise<number | null> {
  return (await liveQuestionCount())?.total ?? null;
}
