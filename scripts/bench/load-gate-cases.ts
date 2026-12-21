/**
 * حالات بوابة التحميل، من صفوف حقيقية في البنك.
 * التشغيل: npx tsx scripts/bench/load-gate-cases.ts
 */
import { checkLoadRow, summarizeLoadVerdicts, type LoadVerdict } from "@/lib/load-gate";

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
    name: "حرف وفهرس متخالفين ومعاهم سبب مكتوب في audit_note",
    row: {
      question: "اختر الإجابة الصحيحة",
      options: ["أ", "ب", "ج", "د"],
      key_letter: "ج",
      correct_index: 0,
      audit_note: "الحرف المطبوع في الكتاب خطأ، والاشتقاق أثبت أن الصواب الخيار (أ).",
    },
    expect: false,
    why: "اختلاف موثّق: الصف بيتحمّل بتحذير، والبوابة بتفرّق بينه وبين الصامت.",
  },
  {
    name: "حرف وفهرس متخالفين وaudit_note فاضي (صامت)",
    row: { question: "اختر الإجابة الصحيحة", options: ["أ", "ب", "ج", "د"], key_letter: "ج", correct_index: 0, audit_note: "   " },
    expect: true,
    why: "audit_note فيه مسافات بس = مفيش سبب مكتوب، فالاختلاف صامت والصف بيتوقف.",
  },
  {
    name: "صف صح/خطأ بحرف t وفهرس 0",
    row: { question: "الماء يغلي عند 100 درجة.", options: ["صح", "خطأ"], key_letter: "t", correct_index: 0, format: "true_false" },
    expect: false,
    why: "t معناها صح مش الاختيار رقم 20. المقارنة الأبجدية كانت بتطلّع اختلاف وهمي.",
  },
  {
    name: "حرف بيشاور على خيار مش موجود في الصف",
    row: { question: "اختر الإجابة الصحيحة", options: ["أ", "ب", "ج", "د"], key_letter: "f", correct_index: 0 },
    expect: false,
    why: "f مش حرف خيار في صف عربي من ٤ خيارات: بيتحول لتحذير، مش رفض.",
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
const verdicts: LoadVerdict[] = [];
for (const c of cases) {
  const v = checkLoadRow(c.row);
  verdicts.push(v);
  const ok = v.hold === c.expect;
  if (ok) pass++;
  const note = v.reasons[0] ?? v.warnings[0] ?? "";
  console.log(`${ok ? "✓" : "✗"} ${c.name}: hold=${v.hold}${note ? " — " + note : ""}`);
  if (!ok) console.log(`    متوقع hold=${c.expect} — ${c.why}`);
}
const sum = summarizeLoadVerdicts(verdicts);
console.log(
  `\n${sum.rows} حالة | اتوقف ${sum.held} | تحذير ${sum.warned} | اختلاف موثّق ${sum.documentedMismatch} | اختلاف صامت ${sum.silentMismatch}`
);
if (sum.silentMismatch > 0 && sum.documentedMismatch === 0) {
  console.log("مفيش حالة موثّقة في المجموعة: العدّاد مش متأكد إنه بيفرّق.");
}
console.log(`\n${pass}/${cases.length} حالة صح`);
if (pass !== cases.length) process.exit(1);
