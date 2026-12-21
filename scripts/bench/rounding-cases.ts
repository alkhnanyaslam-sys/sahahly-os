/**
 * حالات بوابة الحساب: التقريب المسموح، والخطأ اللي لازم يفضل مرفوض.
 * التشغيل: npx tsx scripts/bench/rounding-cases.ts
 */
import { checkQuestion } from "@/lib/exam-check";

type Case = { name: string; q: { number: number; text: string; marks: number; answer: string; solution_steps: string }; expect: "not-held" | "held" };

const cases: Case[] = [
  {
    name: "tan 53° written 1.33 (from 8/6)",
    q: {
      number: 1,
      text: "أوجد محصلة قوتين متعامدتين 6 نيوتن و8 نيوتن، ثم اتجاه المحصلة.",
      marks: 2,
      answer: "1.33",
      solution_steps: "ظا(هـ) = ص / س = 8 / 6 = 1.33",
    },
    expect: "not-held",
  },
  {
    name: "g written 9.8 where 9.81 is used",
    q: {
      number: 2,
      text: "جسم كتلته 2 كجم. احسب وزنه (ج = 9.81 م/ث²).",
      marks: 2,
      answer: "19.6",
      solution_steps: "و = ك × ج = 2 × 9.81 = 19.62",
    },
    expect: "not-held",
  },
  {
    name: "pi written 3.14",
    q: {
      number: 3,
      text: "احسب محيط دائرة نصف قطرها 2 متر (π = 3.14).",
      marks: 2,
      answer: "12.6",
      solution_steps: "المحيط = 2 × 3.14 × 2 = 12.56",
    },
    expect: "not-held",
  },
  {
    name: "real error 1.83 against 1.99 (8%)",
    q: {
      number: 4,
      text: "احسب معامل الانكسار.",
      marks: 2,
      answer: "1.99",
      solution_steps: "ن = جا(س) / جا(ص) = 0.75 / 0.41 = 1.83",
    },
    expect: "held",
  },
  {
    name: "integer identity 10³ = 995 must still fail",
    q: {
      number: 5,
      text: "اكتب قيمة 10³.",
      marks: 1,
      answer: "995",
      solution_steps: "10³ = 995",
    },
    expect: "held",
  },
];

let failed = 0;
for (const c of cases) {
  const res = checkQuestion(c.q);
  // "held" = the arithmetic gate refused the question. "not-held" = it did not
  // refuse it (it may still be handed to the independent checker, which is fine).
  const held = res.status === "mismatch";
  const ok = c.expect === "held" ? held : !held;
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${c.name}: status=${res.status} (expected ${c.expect}) ${res.note ?? ""}`);
}
console.log(failed === 0 ? "all rounding cases behave" : `${failed} case(s) wrong`);
process.exit(failed === 0 ? 0 : 1);
