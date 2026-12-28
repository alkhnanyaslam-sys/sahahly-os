/**
 * اختبار ذاتي لقفل مادة المدرس (الأقسام غير البنك/الورقة/المولد/الملخصات):
 * طلب صريح بمادة تانية، ذكر مادة تانية في عنوان/بحث/شات، صيغ المادة
 * المسجلة تاريخيًا، وكلمات ملتبسة ما تتقفلش غلط.
 * تشغيل: npx tsx scripts/teacher-subject-lock-selftest.ts
 */
import assert from "node:assert/strict";
import {
  mentionedSubjects,
  otherSubjectMention,
  requestedSubjectOf,
  subjectKeyOf,
  subjectRequestViolation,
  subjectTextViolation,
  teacherSubjectLabel,
} from "../src/lib/teacher-subject-lock-core";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

check("صيغ المادة المسجلة بتتقابل بمفتاح واحد", () => {
  assert.equal(subjectKeyOf("فيزياء"), subjectKeyOf("الفيزياء"));
  assert.equal(subjectKeyOf("physics"), subjectKeyOf("الفيزياء"));
  assert.equal(subjectKeyOf("كيمياء"), subjectKeyOf("الكيمياء"));
  assert.equal(subjectKeyOf("عربي"), subjectKeyOf("اللغة العربية"));
  assert.equal(subjectKeyOf("إنجليزي"), subjectKeyOf("اللغة الإنجليزية"));
  assert.equal(subjectKeyOf("رياضيات"), subjectKeyOf("الرياضيات"));
  assert.notEqual(subjectKeyOf("الرياضيات"), subjectKeyOf("الرياضيات التطبيقية"));
  assert.equal(teacherSubjectLabel("فيزياء"), "الفيزياء");
  assert.equal(teacherSubjectLabel("علوم"), "علوم");
});

check("طلب صريح بمادة تانية مرفوض ومادته تعدي", () => {
  assert.ok(subjectRequestViolation("الفيزياء", { subject: "الكيمياء" }));
  assert.ok(subjectRequestViolation("فيزياء", { subject: "chemistry" }));
  assert.equal(subjectRequestViolation("فيزياء", { subject: "الفيزياء" }), null);
  assert.equal(subjectRequestViolation("الفيزياء", {}), null);
  assert.equal(subjectRequestViolation("الفيزياء", { subject: "" }), null);
  // مدرس بلا مادة مختارة وطلب مادة صراحة: مرفوض، وبلا طلب بيعدي.
  assert.ok(subjectRequestViolation("", { subject: "الفيزياء" }));
  assert.equal(subjectRequestViolation("", {}), null);
  // مادة خارج القايمة القانونية: مساواتها بنفسها بس.
  assert.equal(subjectRequestViolation("علوم", { subject: "علوم" }), null);
  assert.ok(subjectRequestViolation("علوم", { subject: "الفيزياء" }));
});

check("لغة محتوى غير لغة المادة مرفوضة", () => {
  assert.ok(subjectRequestViolation("الفيزياء", { language: "en" }));
  assert.equal(subjectRequestViolation("الفيزياء", { language: "ar" }), null);
  assert.equal(subjectRequestViolation("اللغة الإنجليزية", { language: "en" }), null);
  assert.ok(subjectRequestViolation("اللغة الإنجليزية", { language: "fr" }));
  assert.equal(subjectRequestViolation("اللغة الفرنسية", { language: "فرنساوي" }), null);
});

check("استخراج المادة المطلوبة من باراميترات وجسم", () => {
  assert.deepEqual(
    requestedSubjectOf(new URLSearchParams("subject=الكيمياء&language=ar")),
    { subject: "الكيمياء", language: "ar" }
  );
  assert.deepEqual(requestedSubjectOf({ subject_name: "الفيزياء" }), {
    subject: "الفيزياء",
    language: null,
  });
  assert.deepEqual(requestedSubjectOf({ title: "واجب" }), {
    subject: null,
    language: null,
  });
});

check("ذكر مادة تانية في عنوان/بحث/شات مرفوض", () => {
  assert.equal(otherSubjectMention("الفيزياء", "واجب الكيمياء الباب الأول"), "الكيمياء");
  assert.equal(otherSubjectMention("الفيزياء", "اعمل كويز «مراجعة الكيمياء»"), "الكيمياء");
  assert.equal(otherSubjectMention("الفيزياء", "الكيمياء"), "الكيمياء");
  assert.equal(otherSubjectMention("الفيزياء", "اشرحلي درس الأحياء"), "الأحياء");
  assert.equal(otherSubjectMention("الفيزياء", "مجموعة التاريخ تالتة"), "التاريخ");
  assert.equal(otherSubjectMention("الفيزياء", "واجب التاريخ"), "التاريخ");
  assert.equal(otherSubjectMention("الفيزياء", "التاريخ"), "التاريخ");
  assert.equal(otherSubjectMention("الرياضيات التطبيقية", "واجب الرياضيات"), "الرياضيات");
  assert.equal(otherSubjectMention("الفيزياء", "واجب الدراسات الاجتماعية"), "الدراسات الاجتماعية");
  assert.ok(subjectTextViolation("الفيزياء", "واجب الكيمياء", "إنشاء تقييم"));
});

check("مادته هو وكلامه العادي بيعدوا", () => {
  assert.equal(otherSubjectMention("فيزياء", "واجب الفيزياء الباب الأول"), null);
  assert.equal(otherSubjectMention("الفيزياء", "مراجعة الباب الأول من 20"), null);
  assert.equal(otherSubjectMention("الفيزياء", "مين غاب كتير؟"), null);
  assert.equal(otherSubjectMention("الفيزياء", "آخر تاريخ للتسليم إمتى؟"), null);
  assert.equal(otherSubjectMention("الفيزياء", "اكتب بالعربي لو سمحت"), null);
  assert.equal(otherSubjectMention("الفيزياء", "اكتب عربي"), null);
  assert.equal(otherSubjectMention("اللغة العربية", "واجب عربي"), null);
  assert.equal(otherSubjectMention("التاريخ", "واجب التاريخ"), null);
  assert.equal(otherSubjectMention("الرياضيات التطبيقية", "واجب الرياضيات التطبيقية"), null);
  assert.equal(otherSubjectMention("", "واجب الكيمياء"), null);
  assert.equal(subjectTextViolation("الفيزياء", "واجب الباب الأول", "إنشاء تقييم"), null);
});

check("كشف المواد المذكورة بلا تكرار وبأطول اسم أولًا", () => {
  assert.deepEqual(mentionedSubjects("واجب الرياضيات التطبيقية"), ["الرياضيات التطبيقية"]);
  assert.deepEqual(mentionedSubjects("فيزياء وكيمياء"), ["الفيزياء", "الكيمياء"]);
  assert.deepEqual(mentionedSubjects(""), []);
});

console.log(`\nteacher-subject-lock selftest: ${passed} checks passed`);
