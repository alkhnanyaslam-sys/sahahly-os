/**
 * اختبارات وحدة لمصدر الملخص: قفل مادة المدرس، مادة الطالب من منهجه،
 * وسم المصدر، وتأريض البنك.
 * تشغيل: npx tsx src/lib/summary-source-core.selftest.ts
 */
import assert from "node:assert/strict";
import {
  buildBankGrounding,
  canonicalCurriculumSubject,
  summarySourceLabel,
  teacherSubjectLock,
  teacherSummaryBelongsToSubject,
  teacherSummaryTextViolation,
} from "./summary-source-core";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

check("وسم المصدر صريح للأربعة", () => {
  assert.equal(summarySourceLabel("topic"), "موضوع فقط");
  assert.equal(summarySourceLabel("text"), "من نص لصقته");
  assert.equal(summarySourceLabel("file"), "من ملف");
  assert.equal(summarySourceLabel("material"), "من ملف");
  assert.equal(summarySourceLabel("bank"), "من بنك أسئلة نظملي");
});

check("مدرس بلا مادة في الطلب: مادته المختارة هي المادة", () => {
  assert.deepEqual(teacherSubjectLock("الفيزياء", undefined), {
    allowed: true,
    subject: "الفيزياء",
  });
  assert.deepEqual(teacherSubjectLock("الفيزياء", "  "), {
    allowed: true,
    subject: "الفيزياء",
  });
});

check("نفس المادة بصياغة تانية تعدي، ومادة تانية تترفض", () => {
  assert.equal(teacherSubjectLock("الفيزياء", "فيزياء").allowed, true);
  assert.equal(teacherSubjectLock("فيزياء", "physics").allowed, true);
  assert.deepEqual(teacherSubjectLock("الفيزياء", "الكيمياء"), {
    allowed: false,
    reason: "mismatch",
    subject: "الفيزياء",
  });
});

check("مدرس بلا مادة مختارة: مفيش قفل، فيترفض", () => {
  assert.deepEqual(teacherSubjectLock(null, "الفيزياء"), {
    allowed: false,
    reason: "missing",
    subject: "",
  });
  assert.equal(teacherSubjectLock("", undefined).allowed, false);
});

check("موضوع أو نص بمادة تانية يترفض برسالة محترمة تسمي مادة المدرس", () => {
  const topicViolation = teacherSummaryTextViolation("الرياضيات", "ملخص كيمياء — الاتزان الكيميائي");
  assert.match(topicViolation ?? "", /معلش/);
  assert.match(topicViolation ?? "", /الرياضيات/);
  assert.match(topicViolation ?? "", /الكيمياء/);
  assert.equal(teacherSummaryTextViolation("الرياضيات", "التفاضل — قواعد الاشتقاق"), null);
  assert.match(
    teacherSummaryTextViolation("رياضيات", "نص درس فيزياء عن قوانين نيوتن") ?? "",
    /الفيزياء/
  );
});

check("ملخص محفوظ خارج مادة المدرس ما يخصهوش في القائمة والتفاصيل", () => {
  assert.equal(teacherSummaryBelongsToSubject("الرياضيات", "رياضيات"), true);
  assert.equal(teacherSummaryBelongsToSubject("الرياضيات", "الكيمياء"), false);
  assert.equal(teacherSummaryBelongsToSubject(null, "الرياضيات"), false);
});

check("مادة الطالب ترجع باسمها المرجعي من منهجه أو null برّه المنهج", () => {
  const curriculum = [{ name: "الفيزياء" }, { name: "اللغة العربية" }];
  assert.equal(canonicalCurriculumSubject(curriculum, "الفيزياء"), "الفيزياء");
  assert.equal(canonicalCurriculumSubject(curriculum, "فيزياء"), "الفيزياء");
  assert.equal(canonicalCurriculumSubject(curriculum, "الكيمياء"), null);
});

const longExplanation =
  "قوانين نيوتن للحركة تربط القوة المؤثرة في الجسم بعجلته وكتلته، فالعجلة تتناسب طرديًا مع محصلة القوى وعكسيًا مع الكتلة، ويبقى الجسم على حالته من السكون أو الحركة المنتظمة ما لم تؤثر فيه قوة خارجية تغير حالته.";

check("تأريض بنك كافٍ يتبنى ويتعدّ بمصادره", () => {
  const grounding = buildBankGrounding("قوانين نيوتن للحركة", [
    {
      topic: "قوانين نيوتن",
      question: "ما العلاقة بين القوة والعجلة؟",
      explanation: longExplanation,
      model_answer: null,
      source_book: "وزارة التربية والتعليم",
    },
    {
      topic: "الحركة وقوانين نيوتن",
      question: "متى يبقى الجسم ساكنًا؟",
      explanation: longExplanation,
      model_answer: null,
      source_book: "داخلي",
    },
    {
      topic: "الكهرباء الساكنة",
      question: "ما وحدة الشحنة؟",
      explanation:
        "الشحنة الكهربائية كمية أساسية تقاس بالكولوم، وتتفاعل الشحنات المتشابهة بالتنافر والمختلفة بالتجاذب وفق قانون كولوم الذي يربط القوة بمقدار الشحنتين والمسافة بينهما.",
      model_answer: null,
      source_book: "داخلي",
    },
  ]);
  assert.ok(grounding);
  assert.equal(grounding.used, 2);
  assert.deepEqual(grounding.sources, ["وزارة التربية والتعليم", "داخلي"]);
  assert.match(grounding.text, /شرح موثّق/);
  assert.doesNotMatch(grounding.text, /الشحنة/);
});

check("مادة بنك رقيقة أو غير مرتبطة ترجع null فيبقى الوسم موضوع فقط", () => {
  assert.equal(
    buildBankGrounding("قوانين نيوتن للحركة", [
      {
        topic: "قوانين نيوتن",
        question: "سؤال؟",
        explanation: "شرح قصير",
        model_answer: null,
        source_book: "داخلي",
      },
    ]),
    null
  );
  assert.equal(buildBankGrounding("قوانين نيوتن للحركة", []), null);
});

console.log(`summary-source-core selftest: ${passed} passed`);
