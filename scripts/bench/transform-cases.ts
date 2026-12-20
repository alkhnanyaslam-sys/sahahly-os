/**
 * حالات بوابة التحويل: سؤال اتولّد من عبارة في الورقة.
 * التشغيل: npx tsx scripts/bench/transform-cases.ts
 */
import { gateTransformedStatement } from "@/lib/exam-transform-guard";

const physics2017 =
  "امتحان الفيزياء — ثانوي — 2017 1) ضع علامة (صح) أو (خطأ) أمام العبارة: يتكون الطيف الخطي للهيدروجين من خمس مجموعات. 2) ضع علامة (صح) أو (خطأ) أمام العبارة: تستخدم أنبوبة أشعة الكاثود في التليفزيون. 3) ضع علامة (صح) أو (خطأ) أمام العبارة: وحدة قياس الفيض المغناطيسي هي تسلا.متر.";

const cases = [
  {
    name: "العبارة الحقيقية اللي اتولّدت غلط (فيزياء ٢٠١٧)",
    item: {
      question: "وحدة قياس الفيض المغناطيسي هي تسلا.متر، هل هذه العبارة صحيحة؟",
      options: ["العبارة خاطئة تماماً", "العبارة صحيحة", "وحدتها هي الأمبير", "وحدتها هي الفولت"],
      correct_index: 1,
    },
    expect: "review",
    why: "المفتاح بيأكد عبارة من الورقة، وحكم الورقة مش في النص. ده السؤال اللي طلع غلط فعلًا.",
  },
  {
    name: "نفس السؤال لما حكم الورقة معروف (خطأ)",
    item: {
      question: "وحدة قياس الفيض المغناطيسي هي تسلا.متر، هل هذه العبارة صحيحة؟",
      options: ["العبارة خاطئة تماماً", "العبارة صحيحة"],
      correct_index: 1,
    },
    paperVerdict: false,
    expect: "reject",
    why: "المفتاح بيقول صح والورقة بتقول خطأ: رفض مش مراجعة.",
  },
  {
    name: "نفس السؤال والمفتاح مطابق للورقة",
    item: {
      question: "وحدة قياس الفيض المغناطيسي هي تسلا.متر، هل هذه العبارة صحيحة؟",
      options: ["العبارة خاطئة تماماً", "العبارة صحيحة"],
      correct_index: 0,
    },
    paperVerdict: false,
    expect: "pass",
    why: "المفتاح بيقول خطأ والورقة بتقول خطأ.",
  },
  {
    name: "سؤال معرفي عادي مش من الورقة",
    item: {
      question: "ما هي وحدة قياس شدة التيار الكهربي؟",
      options: ["الأمبير", "الفولت", "الأوم", "الواط"],
      correct_index: 0,
    },
    expect: "pass",
    why: "مفيش عبارة في الورقة قريبة منه، فالبوابة مالهاش كلام.",
  },
];

let pass = 0;
for (const c of cases) {
  const v = gateTransformedStatement(c.item, physics2017, c.paperVerdict ?? null);
  const ok = v.outcome === c.expect;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: ${v.outcome} (score ${v.score})`);
  if (!ok) console.log(`    متوقع ${c.expect} — ${c.why}`);
  else if (v.note) console.log(`    ${v.note}`);
}
console.log(`\n${pass}/${cases.length} حالة صح`);
if (pass !== cases.length) process.exit(1);
