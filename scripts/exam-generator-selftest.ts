/**
 * فحص بوابة مولّد الامتحانات: خلط فيزياء/كيمياء وصف/نظام/لغة/جزئية
 * ومصدر تجاري وإجابة واحدة وتفسير. تشغيل: npm run check:exam-generator
 */
import {
  filterVerifiedForGenerator,
  verifyGeneratorQuestion,
  type GeneratorRow,
  type GeneratorScope,
} from "../src/lib/exam-generator-core";
import { buildStudentSourceGate } from "../src/lib/source-books";
import {
  buildPaperLessons,
  cleanLessonLabel,
  matchPaperLessons,
} from "../src/lib/teacher-paper-lessons-core";

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

const gate = buildStudentSourceGate([
  { name: "داخلي", kind: "internal", serving: true, license_status: "internal" },
  { name: "كتاب تجاري", kind: "commercial", serving: true, license_status: "unknown" },
]);

const scope: GeneratorScope = {
  subject: "الفيزياء",
  language: "ar",
  grade: 3,
  system: "general",
  track: "علمي",
  lessonKey: "phy-ch1",
  sourceBook: null,
};

function row(patch: Partial<GeneratorRow>): GeneratorRow {
  return {
    id: "r1",
    subject: "الفيزياء",
    lesson_key: "phy-ch1",
    topic: null,
    stage: null,
    level: null,
    format: "mcq",
    question: "سؤال فيزياء؟",
    options: ["أ", "ب", "ج", "د"],
    correct_index: 1,
    model_answer: "ب",
    explanation: "لأن القانون كذا.",
    marks: 1,
    has_figure: false,
    answer_status: "official",
    source: "internal",
    source_url: null,
    source_page: null,
    grade: 3,
    system: "general",
    track: "علمي",
    language: "ar",
    source_book: "داخلي",
    ...patch,
  };
}

check("فيزياء مطابقة تعدّي", verifyGeneratorQuestion(row({}), scope, gate).ok);
check(
  "كيمياء في امتحان فيزياء تترفض",
  !verifyGeneratorQuestion(row({ subject: "الكيمياء" }), scope, gate).ok
);
check(
  "اسم إنجليزي لنفس المادة يعدّي (physics)",
  verifyGeneratorQuestion(row({ subject: "physics" }), scope, gate).ok
);
check("صف أولى في امتحان تالتة يترفض", !verifyGeneratorQuestion(row({ grade: 1 }), scope, gate).ok);
check(
  "قديم grade=null يعدّي لتالتة بس",
  verifyGeneratorQuestion(row({ grade: null, system: null, track: null }), scope, gate).ok &&
    !verifyGeneratorQuestion(row({ grade: null }), { ...scope, grade: 2 }, gate).ok
);
check(
  "بكالوريا في امتحان عام تترفض",
  !verifyGeneratorQuestion(row({ system: "baccalaureate" }), scope, gate).ok
);
check("شعبة أدبي في امتحان علمي تترفض", !verifyGeneratorQuestion(row({ track: "أدبي" }), scope, gate).ok);
check("لغة إنجليزي في مادة عربي تترفض", !verifyGeneratorQuestion(row({ language: "en" }), scope, gate).ok);
check("لغة غير مسجلة تترفض (صارمة)", !verifyGeneratorQuestion(row({ language: null }), scope, gate).ok);
check("جزئية تانية تترفض", !verifyGeneratorQuestion(row({ lesson_key: "phy-ch2" }), scope, gate).ok);
check(
  "تجاري يترفض في المولّد",
  !verifyGeneratorQuestion(row({ source_book: "كتاب تجاري" }), scope, gate).ok
);
check("محجوب held يترفض", !verifyGeneratorQuestion(row({ answer_status: "held" }), scope, gate).ok);
check("بلا تفسير يترفض", !verifyGeneratorQuestion(row({ explanation: " " }), scope, gate).ok);
check(
  "إجابتين صح (accepted متعدد) يترفض",
  !verifyGeneratorQuestion(row({ accepted_indices: [1, 2] }), scope, gate).ok
);
check(
  "اختيار مكرر بنص الصح يترفض",
  !verifyGeneratorQuestion(row({ options: ["أ", "ب", "ب", "د"] }), scope, gate).ok
);
check(
  "correct_index بره الاختيارات يترفض",
  !verifyGeneratorQuestion(row({ correct_index: 9 }), scope, gate).ok
);

const pool = [
  row({ id: "ok1" }),
  row({ id: "chem", subject: "الكيمياء" }),
  row({ id: "ok2" }),
  row({ id: "held", answer_status: "held" }),
];
const { verified, rejected } = filterVerifiedForGenerator(pool, scope, gate);
check(
  "التصفية تستبدل المرفوض وتسجل سببه",
  verified.length === 2 && rejected.length === 2 && rejected.every((r) => r.reason.length > 0)
);

// جزئيات نظيفة: مصادر ونماذج مخفية، دروس حقيقية بعدّاد ودمج.
check("اسم مصدر يختفي", cleanLessonLabel("موقع د. محمد رزق") === null);
check("رمز نموذج يختفي", cleanLessonLabel("exam-model m3") === null);
check("وزارة نموذج يختفي", cleanLessonLabel("وزارة التربية والتعليم — نموذج استرشادي") === null);
const lessons = buildPaperLessons([
  { topic: "التفاضل", lesson_key: "2026-math:m3" },
  { topic: "التفاضل", lesson_key: "exam-model" },
  { topic: "النهايات والاتصال", lesson_key: null },
  { topic: "موقع د. محمد رزق", lesson_key: "x" },
  { topic: null, lesson_key: "الهندسة الفراغية" },
]);
check(
  "قائمة جزئيات نظيفة بعدّادات",
  lessons.length === 3 && lessons[0].label === "التفاضل" && lessons[0].count === 2
);
check(
  "باب/جزئية يعرض نظيفًا",
  cleanLessonLabel("التفاضل والتكامل/النهايات") === "التفاضل والتكامل — النهايات"
);
check("موضوع نموذج يختفي", cleanLessonLabel("اختبار الدور الأول 2021") === null);
const matched = matchPaperLessons("عاوز اختبار على التفاضل والنهايات", lessons);
check(
  "نص حر يطابق جزئيتين للدمج",
  matched.matched.length === 2 &&
    matched.understood.includes("التفاضل") &&
    matched.understood.includes("النهايات")
);
const mergedScope: GeneratorScope = {
  ...scope,
  lessonKey: null,
  selectionTopics: ["التفاضل", "النهايات والاتصال"],
  selectionLessonKeys: [],
};
check(
  "دمج جزئيتين يقبل منهما ويرفض غيرهما",
  verifyGeneratorQuestion(row({ lesson_key: null, topic: "التفاضل" }), mergedScope, gate).ok &&
    !verifyGeneratorQuestion(row({ lesson_key: null, topic: "الجبر" }), mergedScope, gate).ok
);

if (failures > 0) {
  console.error(`exam-generator selftest: ${failures} failure(s)`);
  process.exit(1);
}
console.log("exam-generator selftest: PASS");
