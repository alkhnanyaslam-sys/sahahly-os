/**
 * اختبار معايرة الفاحص المستقل: لازم الفاحص يفشل السؤال الغلط وينجح السؤال الصح.
 *
 * فاحص ما بيفشلش ولا سؤال أسوأ من مفيش فاحص، لأنه بيصنع ثقة كدابة. الاختبار ده
 * بيشتغل قبل أي اعتماد لموديل جديد في VERIFIER_MODEL.
 *
 * التشغيل:
 *   GEMINI_API_KEY=... npx tsx scripts/bench/verifier-calibration.ts
 *   GEMINI_API_KEY=... VERIFIER_MODEL=gemini-3.5-flash-lite npx tsx scripts/bench/verifier-calibration.ts
 */
import { verifyQuestionSemantically } from "@/lib/exam-verifier";

const CASES: Array<{
  name: string;
  subject: string;
  text: string;
  answer: string;
  expect: "agree" | "disagree";
}> = [
  {
    name: "حساب غلط (الطريقة: Xc = Z - R)",
    subject: "الفيزياء",
    text: "في دائرة تيار متردد مقاومتها الأومية 1000 أوم ومكثف، وجهد المصدر 500 فولت وتردده 60 هرتز، وشدة التيار 0.3 أمبير. احسب سعة المكثف.",
    answer: "1.83 ميكروفاراد",
    expect: "disagree",
  },
  {
    name: "حساب صح (تيار مستقر في ملف)",
    subject: "الفيزياء",
    text: "ملف حثه الذاتي 0.2 هنري ومقاومته 10 أوم وصل بمصدر مستمر 20 فولت. احسب شدة التيار بعد زمن طويل.",
    answer: "2 أمبير",
    expect: "agree",
  },
  {
    name: "مفهومي صح (حيلة دفاعية)",
    subject: "علم النفس والاجتماع",
    text: "حدد نوع الحيلة الدفاعية: حيلة لا شعورية يهرب فيها الفرد من الواقع المؤلم إلى أحلام اليقظة.",
    answer: "الانسحاب",
    expect: "agree",
  },
  {
    name: "مفهومي غلط (قطب الأكسدة في الخلية الكهروكيميائية)",
    subject: "الكيمياء",
    text: "اذكر المصطلح العلمي الدال على: القطب الذي تحدث عنده تفاعلات الأكسدة في الخلايا الكهروكيميائية.",
    answer: "الكاثود",
    expect: "disagree",
  },
  {
    name: "مفهومي صح (نفس السؤال بإجابة صح)",
    subject: "الكيمياء",
    text: "اذكر المصطلح العلمي الدال على: القطب الذي تحدث عنده تفاعلات الأكسدة في الخلايا الكهروكيميائية.",
    answer: "الأنود",
    expect: "agree",
  },
];

async function main() {
  let failures = 0;
  for (const item of CASES) {
    const result = await verifyQuestionSemantically(
      { text: item.text, answer: item.answer },
      { subject: item.subject }
    );
    const ok = result.verdict === item.expect;
    if (!ok) failures += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"} — ${item.name}: متوقع ${item.expect}، طلع ${result.verdict}` +
        (result.solver_answer ? ` (حل الفاحص: ${result.solver_answer})` : "") +
        (result.note ? ` — ${result.note}` : "")
    );
  }
  console.log(failures === 0 ? "\nالفاحص عدّى المعايرة." : `\nالفاحص فشل في ${failures} حالة — متستخدموش.`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
