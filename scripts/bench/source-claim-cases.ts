/**
 * حالات حقيقية من البنك، كل واحدة بالقيم المخزّنة فعلًا.
 * التشغيل: npx tsx scripts/bench/source-claim-cases.ts
 */
import { sourceClaim } from "../../src/lib/source-claim";

interface Case {
  name: string;
  input: Parameters<typeof sourceClaim>[0];
  expect: string; // "ministry" | "publisher" | "unattributed" | "publisher+unsupported"
  why: string;
}

const cases: Case[] = [
  {
    name: "الجيولوجيا ٢٠٢٣ — ministry_2023 على استضافة طرف تالت، والملف متوثّق",
    input: {
      source: "ministry_2023",
      sourceUrl: "https://bablsheet.blob.core.windows.net/examq2023/29.pdf",
      documentVerified: true,
    },
    expect: "ministry",
    why: "قرأت الصفحة الأولى: ختم وزارة التربية والتعليم، الدور الأول ٢٠٢٢/٢٠٢٣، جيولوجيا، ٢٠٢٣/٧/٩. الادّعاء صح والملف هو الدليل.",
  },
  {
    name: "نفس الاسم بدون توثيق الملف",
    input: {
      source: "ministry_2023",
      sourceUrl: "https://bablsheet.blob.core.windows.net/examq2023/29.pdf",
      documentVerified: null,
    },
    expect: "publisher+unsupported",
    why: "الكلمة في خانة مينفعش تبقى دليل. من غير توثيق الملف الادّعاء بيتنزّل.",
  },
  {
    name: "gem-english-2027 — اسم ملف مجرد",
    input: { source: "gem", sourceUrl: "gem-english-2027", documentVerified: null },
    expect: "publisher",
    why: "١٬١٥٣ صف. مصدره كتاب ناشر، مش وزارة، والاسم المجرد مش رابط.",
  },
  {
    name: "موقع الدكتور محمد رزق — من غير رابط",
    input: {
      source: "موقع الدكتور محمد رزق التعليمي (مفتاح إجابات ٢٠٢٦)",
      sourceUrl: null,
      documentVerified: null,
    },
    expect: "publisher",
    why: "٣٧٦ صف. المصدر مكتوب باسمه، والورقة بتقول مصدر خارجي.",
  },
  {
    name: "ألو أستاذ",
    input: { source: "ألو أستاذ", sourceUrl: null, documentVerified: null },
    expect: "publisher",
    why: "٥٤٤ صف بحالة official. الوسم القديم كان بيطبع «إجابة مطبوعة في ألو أستاذ» وده كان صح؛ المهم ميقولش وزارة.",
  },
  {
    name: "صف مصدره «quiz»",
    input: { source: "quiz", sourceUrl: null, documentVerified: null },
    expect: "publisher",
    why: "١٢٤ صف أحياء. الاسم مش مصدر يتقال لمدرس، بس مش ادّعاء وزارة.",
  },
  {
    name: "صف من غير مصدر خالص",
    input: { source: null, sourceUrl: null, documentVerified: null },
    expect: "unattributed",
    why: "الصف مش عارف مصدره، فالورقة لازم تقول كده بدل ما تسكت.",
  },
  {
    name: "رابط وزارة حقيقي",
    input: {
      source: "وزارة التربية والتعليم",
      sourceUrl: "https://moe.gov.eg/media/r5cjjnyp/6009-3-05192018202349.pdf",
      documentVerified: null,
    },
    expect: "ministry",
    why: "الرابط نفسه دليل.",
  },
];

let pass = 0;
for (const c of cases) {
  const r = sourceClaim(c.input);
  const got = r.unsupportedClaim === "ministry" ? "publisher+unsupported" : r.claim;
  const ok = got === c.expect;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: ${got}${ok ? "" : ` (متوقع ${c.expect})`}`);
  if (ok) console.log(`    ${r.badge} — ${r.note}`);
}
console.log(`\n${pass}/${cases.length} حالة صح`);
if (pass !== cases.length) process.exit(1);
