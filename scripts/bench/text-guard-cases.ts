/**
 * حالات حقيقية لبوابة كلام السؤال. كل حالة هنا اتشافت في تشغيل فعلي، مش متخيلة.
 *
 * الحالة اللي خلت الملف ده يتكتب: على ورقة تاريخ، البوابة وقفت 3 أسئلة صحيحة
 * لأن «الأوروبية» كانت في قايمة الغلط بمعنى «الأومية». القاعدة اتصلحت (بقت
 * مربوطة بكلمة «المقاومة») والحالات دي بتقفل الباب على رجوعها.
 *
 * التشغيل: npx tsx scripts/bench/text-guard-cases.ts
 */
import { findTextProblems } from "@/lib/exam-text-guard";

type Case = { text: string; expect: "clean" | "flagged"; why: string };

const CASES: Case[] = [
  { text: "تعد الدول الأوروبية الكبرى توازن القوى فيما بينها على حساب الدول الأخرى.", expect: "clean", why: "تاريخ 2022: «الأوروبية» عربي سليم، والبوابة القديمة وقفت السؤال" },
  { text: "الولايات المتحدة الأمريكية وهجرة اليهود لفلسطين بعد الحرب العالمية الثانية.", expect: "clean", why: "نفس الورقة، سؤال صحيح" },
  { text: "المقاومة الأوروبية في دائرة التيار المتردد تساوي 10 أوم.", expect: "flagged", why: "الغلط الأصلي اللي القاعدة اتعملت عشانه" },
  { text: "التبار الكهربي في الملف يساوي 2 أمبير.", expect: "flagged", why: "غلط اتشاف في التشغيلات" },
  { text: "ترددده تساوي 50 هرتز.", expect: "flagged", why: "حرف مكرر زيادة" },
  { text: "ملف ححث ل عديم المقاومة.", expect: "flagged", why: "غلط اتشاف في التشغيلات" },
  { text: "الأوربيتالات ف,f في ذرة الكربون.", expect: "flagged", why: "رمز علمي بحرف عربي جوه قائمة لاتينية" },
  { text: "سرعة الجسم 5I، فما الزمن اللازم لقطع المسافة؟", expect: "clean", why: "الحد الأيمن: «ف» أول حرف في «فما»، مش رمز في قائمة (وقفت 37 سؤال صحيح قبل الإصلاح)" },
];

let failures = 0;
for (const c of CASES) {
  const problems = findTextProblems(c.text);
  const got = problems.length > 0 ? "flagged" : "clean";
  const ok = got === c.expect;
  if (!ok) failures += 1;
  console.log(`${ok ? "✓" : "✗"} ${c.expect.padEnd(7)} ${c.text.slice(0, 60)}${ok ? "" : ` — got ${got}: ${problems.map((p) => p.found + "/" + p.note).join("، ")}`}`);
  if (!ok) console.log(`    السبب: ${c.why}`);
}
console.log(`\n${CASES.length - failures}/${CASES.length} حالة صح`);
process.exit(failures === 0 ? 0 : 1);
