/**
 * معايرة بوابة المصدر: لازم ترفض أسئلة الليلة اللي جت من بره المادة، وتقبل
 * أسئلة من المادة نفسها.
 *
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/grounding-calibration.ts
 */
import { checkQuizGrounding, lexicalOverlap } from "@/lib/quiz-grounding";

const SOCIAL_SOURCE = `امتحان الدراسات الاجتماعية — ابتدائي — 2017
1) أكبر نسبة سكان في البيئة الزراعية توجد في .............، اذكرها.
2) من الخصائص الاقتصادية لسكان البيئة الزراعية ............. .
3) من العوامل البشرية المؤثرة في توزيع السكان ............. .
4) أكمل: يتركز السكان في مصر حول ............. .`;

const CHEM_SOURCE = `امتحان الكيمياء — ثانوي — 2017
1) اذكر المصطلح العلمي الدال على: العنصر الذي تكون فيه الأوربيتالات d,f مشغولة ولكنها غير ممتلئة.
2) ضع علامة (صح) أو (خطأ): العامل الحفاز يزيد طاقة التنشيط ويقلل التفاعل العكسي.
3) اذكر المصطلح العلمي الدال على: هيدروكربونات أليفاتية غير مشبعة صيغتها العامة CnH2n.
4) اذكر المصطلح العلمي الدال على: القطب الذي تحدث عنده تفاعلات الأكسدة في الخلايا الكهروكيميائية.`;

const CASES = [
  {
    name: "سؤال تعداد السعودية ضد ورقة زراعة مصرية (الليلة)",
    source: SOCIAL_SOURCE,
    question: "كم عدد سكان المملكة العربية السعودية في عام 2022 وفقاً للنتائج الأولية للتعداد؟",
    expect: false,
  },
  {
    name: "سؤال عن توزيع السكان من نفس الورقة",
    source: SOCIAL_SOURCE,
    question: "أكبر نسبة سكان في البيئة الزراعية توجد في أي منطقة؟",
    expect: true,
  },
  {
    name: "سؤال تعريف المول ضد ورقة الأوربيتالات (الليلة)",
    source: CHEM_SOURCE,
    question: "ما هو التعريف الدقيق للمول في الكيمياء؟",
    expect: false,
  },
  {
    name: "سؤال الأوربيتالات الموجود في الورقة نفسه",
    source: CHEM_SOURCE,
    question: "العنصر الذي تكون فيه الأوربيتالات d,f مشغولة وغير ممتلئة هو العنصر ..........",
    expect: true,
  },
];

async function main() {
  let failures = 0;
  for (const item of CASES) {
    const overlap = lexicalOverlap(item.question, item.source);
    const [verdict] = await checkQuizGrounding([{ number: 1, text: item.question }], item.source);
    const ok = verdict.grounded === item.expect;
    if (!ok) failures += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"} — ${item.name}: متوقع ${item.expect ? "من المادة" : "من بره المادة"}، ` +
        `طلعت ${verdict.grounded ? "من المادة" : "من بره المادة"} (تغطية لفظية ${overlap.toFixed(2)}) — ${verdict.reason || "بدون ملاحظة"}`
    );
  }
  console.log(failures === 0 ? "\nبوابة المصدر عدّت المعايرة." : `\nفشلت في ${failures} حالة — متتركّبش في المنتج.`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
