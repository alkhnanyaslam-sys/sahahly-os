/**
 * قلب بركة اختبار البنك وعدّادات الفصول — دوال نقية مختبرة بالبنش.
 *
 * الخلل اللي اتصلح هنا (28 ديسمبر 2026): البركة كانت تُجلب بحدّ واحد
 * بلا ترتيب (PostgREST بيقطعها عند 1000 صف فعليًا) ثم تُفلتر بالفصل
 * في الذاكرة، ففصل عدّاده 318 في مادة 6,900 رجع «0 سؤال جاهز».
 * وعدّادات الفصول كانت تُقرأ من كاش الملخص بلا تصفح، فاتقطعت عند
 * 1000 فصل وإجماليها 5,255 بدل مجموع الكاش كله.
 *
 * القاعدة بعد الإصلاح: الفلترة (مادة/فصل/لغة/بوابة مصدر) في الاستعلام
 * نفسه قبل أي حد، والمعرفات المطابقة كلها تُخلط ثم تُجلب الصفوف
 * الكاملة دفعات لحد ما يكفي القابل للعرض — عشوائية عادلة على البركة
 * كلها، ومفيش سؤال بيتحمّل للعميل قبل البدء.
 */

import { shuffle } from "@/lib/shuffle";

/** حجم دفعة الصفوف الكاملة بعد خلط المعرفات. */
export const POOL_BATCH_SIZE = 200;

/** سقف PostgREST للرد الواحد — أي قراءة أكبر لازم تتصفح. */
export const POSTGREST_PAGE_SIZE = 1000;

/**
 * دفعات المعرفات بترتيب عشوائي عادل: كل معرف مطابق له نفس فرصة
 * الدخول في أول دفعة، مهما كان موضعه في الجدول أو فصلُه.
 */
export function candidateBatches(
  ids: readonly string[],
  batchSize = POOL_BATCH_SIZE,
  random: () => number = Math.random
): string[][] {
  const shuffled = shuffle(ids, random);
  const batches: string[][] = [];
  for (let i = 0; i < shuffled.length; i += batchSize) {
    batches.push(shuffled.slice(i, i + batchSize));
  }
  return batches;
}

/**
 * كفاية البركة: بنوقف جلب الدفعات لما القابل للعرض يكفي المطلوب
 * وزيادة لاحتياطي التكرار، أو لما الدفعات تخلص — وساعتها العدد
 * اللي معانا هو الحقيقي الكامل ويتقال للطالب زي ما هو.
 */
export function poolTarget(numQuestions: number): number {
  return Math.max(numQuestions * 3, numQuestions + 10);
}

export interface ChapterCountRow {
  topic: string | null;
  count: number;
}

export interface ChaptersSummary {
  total: number;
  untopiced: number;
  chapters: { topic: string; count: number }[];
}

/**
 * تجميع صفوف كاش الفصول كلها (بعد تصفحها كاملة): الإجمالي مجموع
 * الفصول + بلا فصل، والفصول المكررة بعد قصّ المسافات بتتدمج،
 * فإجمالي الفصول وعدّاد المادة من نفس مصدر الملخص بيطابقوا.
 */
export function aggregateChapters(rows: readonly ChapterCountRow[]): ChaptersSummary {
  const byTopic = new Map<string, number>();
  let untopiced = 0;
  let total = 0;
  for (const row of rows) {
    const count = Number(row.count) || 0;
    total += count;
    const topic = row.topic?.trim();
    if (!topic) {
      untopiced += count;
      continue;
    }
    byTopic.set(topic, (byTopic.get(topic) ?? 0) + count);
  }
  return {
    total,
    untopiced,
    chapters: [...byTopic.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic, "ar")),
  };
}
