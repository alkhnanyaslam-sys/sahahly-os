/**
 * حالات وحدة الفيض المغناطيسي، كلها من مخرجات حقيقية أو من بنك حقيقي.
 * التشغيل: npx tsx scripts/bench/unit-cases.ts
 */
import { findUnitProblems } from "../../src/lib/exam-text-guard";

const cases = [
  {
    name: "مفتاح سؤال اختيار = تسلا.متر (كويز فيزياء ٢٠١٧)",
    q: { text: "ما هي وحدة قياس الفيض المغناطيسي؟", answer: "تسلا.متر" },
    expect: 1,
    why: "ده المفتاح الغلط اللي اتولّد فعلًا. الصح ويبر.",
  },
  {
    name: "عبارة (صح/خطأ) والإجابة «صحيحة» (نفس الورقة)",
    q: { text: "وحدة قياس الفيض المغناطيسي هي تسلا.متر، هل هذه العبارة صحيحة؟", answer: "العبارة صحيحة" },
    expect: 1,
    why: "نفس الغلط في تاني سؤال، والفحص القديم ما كانش بيشوفه.",
  },
  {
    name: "اختيار غلط مقصود جوه سؤال شغال",
    q: { text: "وحدة قياس الفيض المغناطيسي هي: تسلا.متر / ويبر / تسلا / أمبير.متر", answer: "ويبر" },
    expect: 0,
    why: "«تسلا.متر» هنا مشتّت مقصود، ووقف السؤال بسببه هيبقى غلط البوابة مش غلط السؤال.",
  },
  {
    name: "الوحدة مكتوبة صح",
    q: { text: "وحدة قياس الفيض المغناطيسي هي .........", answer: "تسلا.متر² (ويبر)" },
    expect: 0,
    why: "المربع موجود، مفيش مشكلة.",
  },
  {
    name: "الوحدة مكتوبة صح بأرقام لاتينية",
    q: { text: "وحدة الفيض المغناطيسي .........", answer: "tesla.m2" },
    expect: 0,
    why: "نص لاتيني، القاعدة العربي مش بتلمسه.",
  },
];

let pass = 0;
for (const c of cases) {
  const found = findUnitProblems(c.q);
  const ok = found.length === c.expect;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: ${found.length} مشكلة`);
  if (!ok) console.log(`    ${c.why}`);
}
console.log(`\n${pass}/${cases.length} حالة صح`);
if (pass !== cases.length) process.exit(1);
