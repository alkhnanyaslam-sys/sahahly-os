/**
 * حالات بركة الاختبار وعدّادات الفصول (إصلاح 28 ديسمبر 2026):
 * فصل 318 في مادة 6,900 كان بيرجع «0 سؤال جاهز» لأن البركة اتقطعت
 * قبل فلترة الفصل، وإجمالي الفصول اتقطع عند 1000 فصل.
 */
import {
  aggregateChapters,
  candidateBatches,
  poolTarget,
} from "../../src/lib/quiz-pool-core";

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) {
    failures += 1;
    console.log(`FAIL ${name}`);
  }
}

// بركة مادة كبيرة: معرفات الفصل في آخر الجدول لازم توصل لأول دفعات
// بفرصة عادلة، ومفيش معرف بيضيع أو يتكرر بين الدفعات.
const subjectIds = Array.from({ length: 6900 }, (_, i) => `id-${i}`);
const chapterIds = new Set(subjectIds.slice(-318));
let chapterInFirstBatch = 0;
for (let trial = 0; trial < 20; trial++) {
  const batches = candidateBatches(subjectIds, 200);
  const flat = batches.flat();
  check("all ids exactly once", flat.length === 6900 && new Set(flat).size === 6900);
  chapterInFirstBatch += batches[0]!.filter((id) => chapterIds.has(id)).length;
}
// المتوقع العادل ~9.2 في الدفعة الأولى؛ القطع القديم كان بيدي صفر دائمًا.
check("chapter ids reach first batch fairly", chapterInFirstBatch / 20 > 3);

// بركة فصل مفلترة في الاستعلام: كل معرفاتها موجودة في الدفعات.
const chapterBatches = candidateBatches([...chapterIds], 200);
check("chapter pool complete", chapterBatches.flat().length === 318);
check("chapter pool batches", chapterBatches.length === 2);

check("pool target covers dedupe spares", poolTarget(5) === 15 && poolTarget(20) === 60);

// تجميع الفصول: الإجمالي مجموع الكل، بلا فصل لوحده، والمكرر بعد
// قصّ المسافات بيندمج — فإجمالي الفصول يطابق عدّاد المادة.
const summary = aggregateChapters([
  { topic: "الحمض النووي/الترجمة", count: 318 },
  { topic: " الحمض النووي/الترجمة ", count: 2 },
  { topic: "الخلية", count: 100 },
  { topic: null, count: 50 },
  { topic: "  ", count: 10 },
]);
check("chapters total is full sum", summary.total === 480);
check("chapters untopiced", summary.untopiced === 60);
check(
  "chapters merged and sorted",
  summary.chapters.length === 2 &&
    summary.chapters[0]!.topic === "الحمض النووي/الترجمة" &&
    summary.chapters[0]!.count === 320
);

// كاش أكبر من سقف PostgREST: التجميع على كل الصفوف مش أول 1000.
const bigCache = Array.from({ length: 1305 }, (_, i) => ({
  topic: `فصل ${i}`,
  count: 1,
}));
check("big cache total not truncated", aggregateChapters(bigCache).total === 1305);

if (failures > 0) process.exit(1);
console.log("PASS quiz-pool-cases");
