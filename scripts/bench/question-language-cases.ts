import assert from "node:assert";
import {
  questionLanguageFor,
  questionLanguageOrFilter,
  rowMatchesQuestionLanguage,
} from "../../src/lib/question-language-core";

// طالب اختار عربي لغة دراسة: أسئلة أي مادة عادية عربي، مهما كانت طبعاتها.
assert.equal(questionLanguageFor("الفيزياء", "ar"), "ar");
assert.equal(questionLanguageFor("الكيمياء", "ar"), "ar");
assert.equal(questionLanguageFor("اللغة العربية", "ar"), "ar");
// مادة اللغة نفسها بلغتها حتى لو لغة دراسة الطالب عربي.
assert.equal(questionLanguageFor("اللغة الفرنسية", "ar"), "fr");
assert.equal(questionLanguageFor("اللغة الإنجليزية", "ar"), "en");
assert.equal(questionLanguageFor("اللغة الألمانية", "ar"), "de");
// طالب لغات: المواد العادية بلغة دراسته المحفوظة.
assert.equal(questionLanguageFor("الفيزياء", "en"), "en");
assert.equal(questionLanguageFor("الفيزياء", "fr"), "fr");
// غياب/فساد القيمة يرجع عربي، مش خلط.
assert.equal(questionLanguageFor("الفيزياء", null), "ar");
assert.equal(questionLanguageFor("الفيزياء", undefined), "ar");
assert.equal(questionLanguageFor("الفيزياء", "xx"), "ar");

// محاكاة امتحان وزارة فيزياء لطالب عربي: طبعات عربي وفرنسي وإنجليزي
// وصف بلا لغة — اللي يعدّي عربي وبلا لغة بس، صفر فرنسي/إنجليزي.
const ministryPool = [
  { id: 1, language: "ar" },
  { id: 2, language: "fr" },
  { id: 3, language: "en" },
  { id: 4, language: null },
  { id: 5, language: "ar" },
  { id: 6, language: "fr" },
];
const wanted = questionLanguageFor("الفيزياء", "ar");
const drawn = ministryPool.filter((row) => rowMatchesQuestionLanguage(row.language, wanted));
assert.deepEqual(drawn.map((row) => row.id), [1, 4, 5]);
assert.ok(drawn.every((row) => row.language === null || row.language === "ar"));

// ومادة الفرنسي لطالب عربي: الفرنسي يعدّي والعربي يتشال.
const frenchWanted = questionLanguageFor("اللغة الفرنسية", "ar");
assert.equal(rowMatchesQuestionLanguage("fr", frenchWanted), true);
assert.equal(rowMatchesQuestionLanguage("ar", frenchWanted), false);

// شرط الاستعلام نفسه بيقول نفس الكلام.
assert.equal(questionLanguageOrFilter("ar"), "language.is.null,language.eq.ar");
assert.equal(questionLanguageOrFilter("fr"), "language.is.null,language.eq.fr");

console.log("question language cases ok");
