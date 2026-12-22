/**
 * حالات بوابة مصدر الطالب العادي (إصلاح 22 ديسمبر 2026).
 * التشغيل: npx tsx scripts/bench/student-source-gate-cases.ts
 * (وبيدخل تلقائيًا في npm run test:bench بنمط *-cases.ts)
 *
 * القاعدة: الطالب العادي (بوابة الكتب مقفولة) يشوف الوزاري الرسمي
 * والأصلي الداخلي والمرخّص الموثّق بس، وكلهم serving=true؛ التجاري
 * license unknown/unlicensed محجوب، وserving=false يقفل على الكل،
 * وبلا مصدر مجهول فمحجوب. المالك يشوف كل اللي مش مقفول.
 * الصف الـheld حكمه isPrintable + حالات الإجابة القابلة للخدمة،
 * وبيتثبت هنا إن مصدره المسموح لوحده مايفتحهوش.
 */
import {
  buildStudentSourceGate,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  type SourceBookGateRow,
} from "../../src/lib/source-books";
import { isPrintable, type BankQuestion } from "../../src/lib/question-bank-paper";
import { PRINTABLE_ANSWER_STATUSES } from "../../src/lib/student-track";

const registry: SourceBookGateRow[] = [
  { name: "وزارة التربية والتعليم", kind: "ministry", serving: true, license_status: "ministry_official" },
  { name: "وزارة التربية والتعليم — امتحانات الثانوية العامة 2023", kind: "ministry", serving: true, license_status: "ministry_official" },
  { name: "داخلي", kind: "internal", serving: true, license_status: "internal" },
  { name: "كتاب مرخّص موثّق", kind: "commercial", serving: true, license_status: "licensed" },
  { name: "المعاصر في الفيزياء", kind: "commercial", serving: true, license_status: "unknown" },
  { name: "كتاب بلا حق خدمة", kind: "commercial", serving: true, license_status: "unlicensed" },
  { name: "مصدر مفتوح موثّق", kind: "commercial", serving: true, license_status: "open_licensed" },
  { name: "داخلي مقفول", kind: "internal", serving: false, license_status: "internal" },
  { name: "وزارة التربية والتعليم — نسخة مقفولة", kind: "ministry", serving: false, license_status: "ministry_official" },
  { name: "داخلي بلا serving صريح", kind: "internal", serving: null, license_status: "internal" },
];

const gate = buildStudentSourceGate(registry);

interface Case {
  name: string;
  sourceBook: string | null;
  bookGateOpen: boolean;
  expect: boolean;
  why: string;
}

const cases: Case[] = [
  { name: "داخلي أصلي يظهر للطالب العادي", sourceBook: "داخلي", bookGateOpen: false, expect: true, why: "قلب الإصلاح: kind=internal وserving=true." },
  { name: "وزاري يظهر للطالب العادي", sourceBook: "وزارة التربية والتعليم", bookGateOpen: false, expect: true, why: "رسمي موثّق." },
  { name: "وزاري بصيغة السنة يظهر", sourceBook: "وزارة التربية والتعليم — امتحانات الثانوية العامة 2023", bookGateOpen: false, expect: true, why: "البادئة هي الحكم، مش النص الكامل." },
  { name: "وزاري غير مسجّل لسه يظهر بالبادئة", sourceBook: "وزارة التربية والتعليم — امتحانات 2024", bookGateOpen: false, expect: true, why: "سلوك ما قبل الإصلاح للوزاري بس." },
  { name: "مرخّص موثّق يظهر للطالب العادي", sourceBook: "كتاب مرخّص موثّق", bookGateOpen: false, expect: true, why: "license_status=licensed وserving=true." },
  { name: "مفتوح موثّق يظهر للطالب العادي", sourceBook: "مصدر مفتوح موثّق", bookGateOpen: false, expect: true, why: "open_licensed موثّق." },
  { name: "تجاري license unknown لا يظهر للطالب العادي", sourceBook: "المعاصر في الفيزياء", bookGateOpen: false, expect: false, why: "لا فتح تجاري بلا ترخيص موثّق." },
  { name: "تجاري غير مسجّل أصلًا لا يظهر", sourceBook: "كتاب تجاري جديد", bookGateOpen: false, expect: false, why: "غير موثّق = محجوب، مش مفتوح بالغياب." },
  { name: "unlicensed لا يظهر ولو serving=true", sourceBook: "كتاب بلا حق خدمة", bookGateOpen: false, expect: false, why: "معروف إنه بلا حق خدمة." },
  { name: "serving=false داخلي لا يظهر", sourceBook: "داخلي مقفول", bookGateOpen: false, expect: false, why: "القفل يقفل أي مصدر." },
  { name: "serving=false وزاري لا يظهر رغم البادئة", sourceBook: "وزارة التربية والتعليم — نسخة مقفولة", bookGateOpen: false, expect: false, why: "hidden يتقدّم على بادئة الوزارة." },
  { name: "داخلي بلا serving=true صريح لا يظهر", sourceBook: "داخلي بلا serving صريح", bookGateOpen: false, expect: false, why: "الغياب مش فتح." },
  { name: "بلا source_book لا يظهر للطالب العادي", sourceBook: null, bookGateOpen: false, expect: false, why: "مصدر مجهول الحق." },
  { name: "تجاري unknown يظهر للمالك (بوابة مفتوحة)", sourceBook: "المعاصر في الفيزياء", bookGateOpen: true, expect: true, why: "سلوك المالك زي ما هو." },
  { name: "بلا source_book يظهر للمالك زي قبل الإصلاح", sourceBook: null, bookGateOpen: true, expect: true, why: "صفوف المالك القديمة ماتتكسرش." },
  { name: "serving=false لا يظهر حتى للمالك", sourceBook: "داخلي مقفول", bookGateOpen: true, expect: false, why: "القفل على الكل." },
];

let pass = 0;
for (const c of cases) {
  const got = sourceAllowedForStudent(c.sourceBook, gate, c.bookGateOpen);
  const ok = got === c.expect;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: allowed=${got} expect=${c.expect}`);
  if (!ok) console.log(`    ${c.why}`);
}

// شرط القاعدة: لازم يشمل الداخلي والوزاري والمرخّص، ومايشملش التجاري unknown.
const filter = regularStudentSourceFilter(gate);
const filterChecks: [string, boolean][] = [
  ["شرط القاعدة يشمل «داخلي»", filter.includes('"داخلي"')],
  ["شرط القاعدة يشمل المرخّص الموثّق", filter.includes('"كتاب مرخّص موثّق"')],
  ["شرط القاعدة فيه بادئة الوزارة", filter.includes('source_book.like."وزارة التربية والتعليم%"')],
  ["شرط القاعدة مايشملش التجاري unknown", !filter.includes("المعاصر")],
  ["شرط القاعدة مايشملش المقفول serving", !filter.includes("مقفول")],
];
for (const [name, ok] of filterChecks) {
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${name}`);
}

// held: مصدر مسموح لوحده مايفتحش صف محجوز — حالة الإجابة حكم مستقل
// في كل سطح (isPrintable + PRINTABLE_ANSWER_STATUSES).
const heldRow = {
  question: "سؤال داخلي محجوز؟",
  options: ["أ", "ب", "ج", "د"],
  options_latex: null,
  figures: null,
  has_figure: false,
  needs_figure: false,
  answer_status: "held",
  model_answer: "أ",
  parts: null,
  answer_confirmed: true,
  row_state: "held",
  passage_id: null,
} as unknown as BankQuestion;
const heldChecks: [string, boolean][] = [
  ["held مصدره مسموح لكن isPrintable يرفضه", sourceAllowedForStudent("داخلي", gate, false) && !isPrintable(heldRow, true).ok],
  ["held مش في حالات الإجابة القابلة للخدمة", !(PRINTABLE_ANSWER_STATUSES as readonly string[]).includes("held")],
  [
    "نفس الصف derived/ready يعدّي isPrintable",
    isPrintable({ ...heldRow, answer_status: "derived", row_state: "ready" } as BankQuestion, true).ok,
  ],
];
for (const [name, ok] of heldChecks) {
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${name}`);
}

const total = cases.length + filterChecks.length + heldChecks.length;
console.log(`\n${pass}/${total} حالة صح`);
if (pass !== total) process.exit(1);
