/**
 * حالات مراجعة مفتاح الكويز، من تشغيلات حقيقية الليلة.
 *
 * التشغيل: npx tsx scripts/bench/quiz-key-audit-cases.ts
 *
 * الحالات دي هي اللي اتبنت عليها الأرقام: ٤ مفاتيح غلط معروفة (الفيض المغناطيسي)،
 * وسؤالين سليمين الموديل المستقل شكّ فيهم واتأكدت بالقراءة إنهم صح، وسؤالين
 * أوقفتهم النسخة الأولى من قاعدة الشرح غلط (substring جوه كلمة أطول).
 */
import { auditQuizKey, decideQuizKeyAudit } from "@/lib/quiz-key-audit";

interface Case {
  name: string;
  item: Parameters<typeof auditQuizKey>[0];
  expectFindings: boolean;
}

const CASES: Case[] = [
  {
    name: "الفيض: المفتاح «تسلا.متر» في سؤال عن الوحدة",
    item: {
      format: "mcq",
      question: "ما هي وحدة قياس الفيض المغناطيسي؟",
      options: ["تسلا.متر", "ويبر", "تسلا", "أمبير.متر"],
      correct_index: 0,
      explanation: "وحدة الفيض المغناطيسي هي تسلا.متر.",
    },
    expectFindings: true,
  },
  {
    name: "الفيض: عبارة الورقة اتأكدت «صحيحة» والعبارة نفسها غلط",
    item: {
      format: "mcq",
      question: "وحدة قياس الفيض المغناطيسي هي تسلا.متر، هل هذه العبارة صحيحة؟",
      options: ["العبارة خاطئة تماماً", "العبارة صحيحة", "وحدتها هي الأمبير", "وحدتها هي الفولت"],
      correct_index: 1,
      explanation: "العبارة صحيحة لأن تسلا.متر هي وحدة الفيض.",
    },
    expectFindings: true,
  },
  {
    name: "الفيض: العبارة في الخيارات والمفتاح «صحيحة»",
    item: {
      format: "mcq",
      question: "أي من العبارات التالية صحيحة بخصوص وحدة قياس الفيض المغناطيسي؟",
      options: ["العبارة صحيحة", "العبارة خاطئة", "الوحدة هي تسلا فقط", "الوحدة هي جول"],
      correct_index: 0,
      explanation: "وحدة الفيض المغناطيسي تسلا.متر.",
    },
    expectFindings: true,
  },
  {
    name: "الفيض: مفتاح سليم (ويبر) — لازم يعدي",
    item: {
      format: "mcq",
      question: "وحدة قياس الفيض المغناطيسي هي:",
      options: ["تسلا.متر", "ويبر", "تسلا", "أمبير"],
      correct_index: 1,
      explanation: "الويبر = تسلا.متر².",
    },
    expectFindings: false,
  },
  {
    name: "سؤال سليم: «شرعية» جوه «غير شرعية» (إنذار كاذب من النسخة الأولى)",
    item: {
      format: "mcq",
      question: "تعتبر هجرة الفرد بغير الطرق القانونية هجرة .............",
      options: ["شرعية", "غير شرعية", "داخلية", "طوعية"],
      correct_index: 1,
      explanation: "الهجرة غير الشرعية هي انتقال الأفراد عبر الحدود دون استيفاء الشروط القانونية.",
    },
    expectFindings: false,
  },
  {
    name: "سؤال سليم: خيار مذكور في الشرح منفي (إنذار كاذب من النسخة الأولى)",
    item: {
      format: "mcq",
      question: "أي من العبارات التالية حول العولمة صحيحة وفقاً للمنهج؟",
      options: [
        "عملية منظمة تحدث بتخطيط مسبق",
        "عملية عفوية وليست منظمة بتخطيط مسبق",
        "عملية تقتصر على الجانب الاقتصادي فقط",
        "عملية تهدف إلى محو الثقافات المحلية تماماً",
      ],
      correct_index: 1,
      explanation: "العولمة عملية شاملة وليست عملية منظمة تحدث بتخطيط مسبق كما يشاع.",
    },
    expectFindings: false,
  },
  {
    name: "علم نفس: «الطاقة» و«القدرة» مش سؤال عن وحدة (إنذار كاذب من النسخة الأولى)",
    item: {
      format: "mcq",
      question: "حدد نوع الحيلة الدفاعية: تحويل الطاقة النفسية المتعلقة بأحد الدوافع غير المقبولة إلى نشاط مقبول.",
      options: ["التسامي", "الإسقاط", "التبرير", "النكوص"],
      correct_index: 0,
      explanation: "التسامي هو تحويل الطاقة النفسية إلى نشاط مقبول ومفيد.",
    },
    expectFindings: false,
  },
];

let pass = 0;
let fail = 0;
for (const c of CASES) {
  const findings = auditQuizKey(c.item);
  const got = findings.length > 0;
  const ok = got === c.expectFindings;
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${c.name}${got ? " | " + findings.map((f) => f.defect).join(",") : ""}`);
}

// عقد القرار: مفتاح غلط + مراجعة بتسمّي عيب => review، وكل الحالات show=true.
const v1 = decideQuizKeyAudit({ findings: [], solverChoice: 2, keyIndex: 1, audit: { keyCorrect: "no", defect: "fact", evidence: "الوحدة الصحيحة ويبر" } });
const v2 = decideQuizKeyAudit({ findings: [], solverChoice: 0, keyIndex: 1, audit: { keyCorrect: "yes", defect: "none", evidence: "" } });
const v3 = decideQuizKeyAudit({ findings: [], solverChoice: 0, keyIndex: 1, audit: null });
const contract = v1.review && !v2.review && !v3.review && v1.show && v2.show && v3.show;
console.log(`${contract ? "ok  " : "FAIL"} عقد القرار: review بس لما فيه مراجعة بتسمّي عيب، وshow دايمًا`);
if (!contract) fail += 1;
else pass += 1;

console.log(`\n${pass}/${CASES.length + 1} cases`);
process.exit(fail === 0 ? 0 : 1);
