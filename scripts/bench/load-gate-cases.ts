/**
 * حالات بوابة التحميل، من صفوف حقيقية في البنك.
 * التشغيل: npx tsx scripts/bench/load-gate-cases.ts
 */
import { checkLoadRow } from "@/lib/load-gate";

const cases = [
  {
    name: "سؤال بيشاور على شكل ومفيش شكل (صف حقيقي، أحياء)",
    row: { question: "الشكل المقابل يوضح جزء من قطاع عرضى في ساق نبات حديث ذو فلقتين، ادرسه ثم أجب", figures: null },
    expect: true,
    why: "ده الصف اللي دخل من مسار غير الكويز ووصل للطلبة.",
  },
  {
    name: "سؤال لاتيني وشكل بتسميات عربية",
    row: { question: "The diagram below shows a wave travelling along a string.", figures: [{ label: "الموجة" }] },
    expect: true,
    why: "التسميات مش بلغة السؤال.",
  },
  {
    name: "سؤال بيشاور على شكل ومعه شكل",
    row: { question: "في الشكل المقابل جسم على مستوى أفقي خشن.", figures: [{ url: "fig.png", label: "الشكل" }] },
    expect: false,
    why: "الشكل موجود، مفيش سبب للتوقف.",
  },
  {
    name: "سؤال عادي من غير إشارة شكل",
    row: { question: "ما هي وحدة قياس شدة التيار الكهربي؟", figures: null },
    expect: false,
    why: "مفيش إشارة، مفيش توقف.",
  },
  {
    name: "الصف معلّم needs_figure من غير شكل",
    row: { question: "احسب شدة التيار المار في الموصل.", needs_figure: true, figures: [] },
    expect: true,
    why: "العلامة نفسها سبب كافٍ للتوقف.",
  },
  {
    name: "has_figure معلّم والشكل كائن مش مصفوفة",
    row: { question: "ما هي وحدة قياس شدة التيار الكهربي؟", has_figure: true, figures: { path: "a.png" } },
    expect: true,
    why: "الـ renderer بيقرا المصفوفة بس، فالكائن مش هيرسم حاجة.",
  },
  {
    name: "has_figure معلّم والشكل مصفوفة فاضية",
    row: { question: "ما هي وحدة قياس شدة التيار الكهربي؟", has_figure: true, figures: [] },
    expect: true,
    why: "مصفوفة فاضية = الصفحة مش هترسم حاجة.",
  },
  {
    name: "has_figure معلّم والشكل مصفوفة فيها عنصر",
    row: { question: "ما هي وحدة قياس شدة التيار الكهربي؟", has_figure: true, figures: [{ path: "a.png" }] },
    expect: false,
    why: "الشكل مكتوب بالشكل اللي الـ renderer بيقراه.",
  },
  {
    name: "حرف الإجابة والفهرس بيتخالفوا",
    row: { question: "اختر الإجابة الصحيحة", options: ["أ", "ب", "ج", "د"], key_letter: "أ", correct_index: 1 },
    expect: true,
    why: "الحرف بيشاور على الاختيار 0 والفهرس على 1: الصف بيصحح غلط.",
  },
  {
    name: "حرف الإجابة موجود ومفيش فهرس",
    row: { question: "اختر الإجابة الصحيحة", options: ["أ", "ب", "ج", "د"], key_letter: "ج", correct_index: null },
    expect: true,
    why: "الحرف معروف والفهرس ناقص: الصف مش هيقدر يصحح.",
  },
  {
    name: "حرف وفهرس متوافقين",
    row: { question: "اختر الإجابة الصحيحة", options: ["أ", "ب", "ج", "د"], key_letter: "ج", correct_index: 2 },
    expect: false,
    why: "الحرف والفهرس على نفس الاختيار.",
  },
];



let pass = 0;
for (const c of cases) {
  const v = checkLoadRow(c.row);
  const ok = v.hold === c.expect;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: hold=${v.hold}${v.reasons.length ? " — " + v.reasons[0] : ""}`);
  if (!ok) console.log(`    متوقع hold=${c.expect} — ${c.why}`);
}
console.log(`\n${pass}/${cases.length} حالة صح`);
if (pass !== cases.length) process.exit(1);
