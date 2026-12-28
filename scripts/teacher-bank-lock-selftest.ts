/**
 * فحص قفل مادة المدرس في البنك: مادة تانية مرفوضة، جزئيات نظيفة
 * بلا مصادر/نماذج ومدمجة، ونص حر بيتطابق مع جزئيات مادته بس.
 * تشغيل: npm run check:teacher-bank
 */
import {
  cleanPartialLabel,
  groupTeacherBankPartials,
  lockedSubjectOf,
  matchFreeTextToPartials,
  parseTeacherBankScope,
  partialSelectionOrFilter,
  subjectRequestAllowed,
} from "../src/lib/teacher-bank-core";
import {
  filterVerifiedForGenerator,
  type GeneratorRow,
  type GeneratorScope,
} from "../src/lib/exam-generator-core";
import { buildStudentSourceGate } from "../src/lib/source-books";
import { selectPaper, type BankQuestion } from "../src/lib/question-bank-paper";

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

// قفل المادة
check("مادة قانونية تتقفل", lockedSubjectOf("الفيزياء") === "الفيزياء");
check("اسم إنجليزي يتحول لقانوني", lockedSubjectOf("physics") === "الفيزياء");
check("مادة غير معروفة تقفل fail-closed", lockedSubjectOf("مادة مخترعة") === null);
check("فاضي يقفل", lockedSubjectOf("") === null && lockedSubjectOf(null) === null);
check(
  "طلب مادة تانية مرفوض وطلب مادته/الغياب مقبول",
  !subjectRequestAllowed("الفيزياء", "الكيمياء") &&
    subjectRequestAllowed("الفيزياء", "physics") &&
    subjectRequestAllowed("الفيزياء", null) &&
    subjectRequestAllowed("الفيزياء", "")
);

// النطاق
check(
  "نطاق افتراضي تالتة/عام/مشترك",
  JSON.stringify(parseTeacherBankScope({})) ===
    JSON.stringify({ grade: 3, system: "general", track: null })
);
check("صف غلط صريح يترفض", parseTeacherBankScope({ grade: 5 }) === null);
check("نظام غلط صريح يترفض", parseTeacherBankScope({ system: "azhar" }) === null);

// جزئيات نظيفة بلا مصادر/نماذج
check(
  "مفتاح مصدر يبقى فصل/درس نظيف",
  cleanPartialLabel("physics-emtehan:ch1:l1") === "الفصل 1 — الدرس 1"
);
check(
  "عنوان عربي منهجي يفضل زي ما هو",
  cleanPartialLabel("الوحدة الأولى/الفصل الرابع") === "الوحدة الأولى — الفصل الرابع"
);
check("مفتاح نموذج بس ما يصنعش جزئية", cleanPartialLabel("2026-physics:m7") === null);
check("كود مصدر بس ما يصنعش جزئية", cleanPartialLabel("refbio-2027:CT1") === null);
check(
  "اسم كتاب في العنوان يتحذف",
  cleanPartialLabel("كتاب الامتحان:التيار الكهربي") === "التيار الكهربي"
);

const partials = groupTeacherBankPartials([
  { lesson_key: "physics-emtehan:ch1:l1", topic: "التيار الكهربي" },
  { lesson_key: "other-book:ch1:l1", topic: "قانون أوم" },
  { lesson_key: "physics-emtehan:ch1:l2", topic: "المقاومة الكهربية" },
  { lesson_key: "2026-physics:m7", topic: null },
  { lesson_key: "الوحدة الثانية/الفصل السابع", topic: "الحث الكهرومغناطيسي" },
]);
check(
  "نفس الجزئية من مفاتيح مختلفة بند واحد مدمج بعدد مجموع",
  partials.length === 3 &&
    partials[0].label === "الفصل 1 — الدرس 1" &&
    partials[0].count === 2 &&
    partials[0].lessonKeys.length === 2
);
check(
  "لا اسم مصدر ولا نموذج في القائمة",
  partials.every(
    (partial) =>
      !/emtehan|other-book|2026|m7/.test(partial.label) &&
      !partial.id.includes("emtehan")
  )
);
check(
  "عناوين الموضوعات أسماء بديلة نظيفة",
  partials[0].aliases.includes("التيار الكهربي")
);

// النص الحر: جزئيات مادته بس + فهم النطاق
const byText = matchFreeTextToPartials(
  "عاوز اختبار على التيار الكهربي وقانون أوم بس",
  partials,
  "الفيزياء"
);
check(
  "نص حر يتطابق مع جزئية مادته",
  byText.matched.length === 1 && byText.matched[0].label === "الفصل 1 — الدرس 1"
);
const byChapter = matchFreeTextToPartials("امتحان على الفصل الأول كله", partials, "الفيزياء");
check(
  "إشارة فصل صريحة تجيب دروس الفصل",
  byChapter.matched.length === 2 &&
    byChapter.matched.every((item) => item.label.startsWith("الفصل 1"))
);
const foreign = matchFreeTextToPartials("عاوز اختبار كيمياء على العضوية", partials, "الفيزياء");
check("طلب مادة تانية في النص الحر يتكشف", foreign.foreignSubject);
const scoped = matchFreeTextToPartials(
  "اختبار تانية ثانوي بكالوريا علمي على الحث الكهرومغناطيسي",
  partials,
  "الفيزياء"
);
check(
  "صف/نظام/شعبة صراحة في النص تتفهم",
  scoped.scopePatch.grade === 2 &&
    scoped.scopePatch.system === "baccalaureate" &&
    scoped.scopePatch.track === "علمي" &&
    scoped.matched.some((item) => item.label.includes("الفصل السابع"))
);
const lessonOrdinal = matchFreeTextToPartials("على الدرس التالت", partials, "الفيزياء");
check(
  "«الدرس التالت» مش صف تالتة",
  lessonOrdinal.scopePatch.grade === undefined
);
const noMatch = matchFreeTextToPartials("عاوز اختبار على حاجة مش في المنهج خالص", partials, "الفيزياء");
check("نص ما اتطابقش يرجع فاضي بلا تخمين", noMatch.matched.length === 0);

// بوابة المولّد بجزئيات متعددة مدمجة
const gate = buildStudentSourceGate([
  { name: "داخلي", kind: "internal", serving: true, license_status: "internal" },
]);
const scope: GeneratorScope = {
  subject: "الفيزياء",
  language: "ar",
  grade: 3,
  system: "general",
  track: null,
  lessonKey: null,
  lessonKeys: ["a:ch1:l1", "b:ch1:l2"],
  sourceBook: null,
};
function genRow(patch: Partial<GeneratorRow>): GeneratorRow {
  return {
    id: "r1",
    subject: "الفيزياء",
    lesson_key: "a:ch1:l1",
    topic: null,
    stage: null,
    level: null,
    format: "mcq",
    question: "سؤال؟",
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
    track: null,
    language: "ar",
    source_book: "داخلي",
    ...patch,
  };
}
const filtered = filterVerifiedForGenerator(
  [
    genRow({ id: "l1" }),
    genRow({ id: "l2", lesson_key: "b:ch1:l2" }),
    genRow({ id: "l3", lesson_key: "a:ch2:l1" }),
    genRow({ id: "chem", subject: "الكيمياء" }),
  ],
  scope,
  gate
);
check(
  "المولّد يدمج جزئيتين ويرفض جزئية تالتة ومادة تانية",
  filtered.verified.map((row) => row.id).join(",") === "l1,l2" &&
    filtered.rejected.length === 2 &&
    filtered.rejected.every((row) => !row.reason.includes("الكيمياء"))
);

// اختيار الورقة دفاع أخير: مادة/جزئية بره المختار ما تدخلش
function paperRow(patch: Partial<BankQuestion>): BankQuestion {
  return {
    id: "p1",
    subject: "الفيزياء",
    lesson_key: "a:ch1:l1",
    topic: null,
    stage: null,
    level: null,
    format: "mcq",
    question: "سؤال فيزياء أول؟",
    options: ["أ", "ب", "ج", "د"],
    correct_index: 1,
    model_answer: "ب",
    explanation: "شرح",
    marks: 1,
    has_figure: false,
    answer_status: "official",
    source: "internal",
    source_url: null,
    source_page: null,
    ...patch,
  };
}
const paper = selectPaper(
  [
    paperRow({ id: "ok" }),
    paperRow({ id: "chem", subject: "الكيمياء", question: "سؤال كيمياء؟" }),
    paperRow({ id: "other-lesson", lesson_key: "a:ch9:l9", question: "سؤال درس تاني؟" }),
  ],
  {
    subject: "الفيزياء",
    lessonKeys: ["a:ch1:l1"],
    count: 3,
    totalMarks: 3,
    allowFigures: true,
  }
);
check(
  "الورقة فيها سؤال مادته وجزئيته بس",
  paper.questions.length === 1 && paper.questions[0].id === "ok"
);

// رياضيات: التصنيف في topic وlesson_key فاضي — جزئيات باب/درس نظيفة.
const mathPartials = groupTeacherBankPartials([
  { lesson_key: null, topic: "التفاضل/النهايات" },
  { lesson_key: null, topic: "التفاضل والتكامل/النهايات" },
  { lesson_key: null, topic: "الجبر/المتتابعات" },
  { lesson_key: null, topic: "اختبار الدور الأول 2021" },
  { lesson_key: null, topic: "موقع د. محمد رزق" },
]);
check(
  "جزئيات topic بلا lesson_key تظهر مدمجة ونظيفة",
  mathPartials.length === 2 &&
    mathPartials.some(
      (p) => p.label === "التفاضل والتكامل — النهايات" && p.count === 2 && p.topics.length === 2
    )
);
const mathMatch = matchFreeTextToPartials(
  "عاوز اختبار على النهايات والمتتابعات مع بعض",
  mathPartials,
  "الرياضيات"
);
check("نص حر رياضيات يطابق جزئيتين للدمج", mathMatch.matched.length === 2);

// تجميع RPC مرجّح: 22,090 سؤال رياضيات ما يتقطعوش عند 1000/20000،
// والعدّادات مجموعها كامل وذيل topic الوحيد بيطوى بلا ما يضيع.
const aggregatedMath = groupTeacherBankPartials([
  { lesson_key: null, topic: "التفاضل والتكامل/النهايات", count: 12000 },
  { lesson_key: null, topic: "الجبر/المتتابعات", count: 10081 },
  { lesson_key: null, topic: "الجبر/سيناريو سؤال وحيد", count: 9 },
  { lesson_key: "2026-math:m7", topic: null, count: 500 },
]);
check(
  "صفوف مجمّعة بعدّادات كاملة فوق سقف 20000 والذيل مطوي",
  aggregatedMath.reduce((sum, p) => sum + p.count, 0) === 22090 &&
    aggregatedMath.some((p) => p.label === "التفاضل والتكامل — النهايات" && p.count === 12000) &&
    aggregatedMath.some(
      (p) => p.label === "تدريبات شاملة على الجبر" && p.count === 9 && p.topics.length === 1
    )
);
check(
  "نص حر يطابق اسم موضوع مطوي من aliases",
  matchFreeTextToPartials("عاوز سيناريو سؤال وحيد", aggregatedMath, "الرياضيات").matched
    .length >= 1
);

// اختيار بالمفتاح ما يتوسعش بالموضوع، واختيار بالموضوع يفضل بالموضوع.
const keyLabeled = groupTeacherBankPartials([
  { lesson_key: "physics-emtehan:ch1:l1", topic: "التيار الكهربي" },
]);
check(
  "جزئية مفتاحها منهجي اختيارها بالمفتاح بس لا بالموضوع",
  keyLabeled[0].lessonKeys.length === 1 && keyLabeled[0].topics.length === 0
);
check(
  "فلتر اختيار الموضوعات والمفاتيح",
  partialSelectionOrFilter([], ["التفاضل/النهايات"]) ===
    'topic.in.("التفاضل/النهايات")' &&
    partialSelectionOrFilter(["a:ch1:l1"], ["التيار"]) ===
      'lesson_key.in.("a:ch1:l1"),topic.in.("التيار")' &&
    partialSelectionOrFilter([], []) === null
);

if (failures > 0) {
  console.error(`teacher-bank-lock selftest: ${failures} failure(s)`);
  process.exit(1);
}
console.log("teacher-bank-lock selftest: PASS");
