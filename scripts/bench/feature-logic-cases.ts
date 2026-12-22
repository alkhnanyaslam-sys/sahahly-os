/**
 * حالات منطق الميزات (مراجعة 22 ديسمبر 2026): الدرجة بتتحسب من نص
 * الإجابة والمجموعة المقبولة، والسؤال الناقص ما يظهرش جاهزًا، وبوابة
 * الكتب افتراضيها مقفول على المالك.
 */
import { resolveCorrectIndex } from "../../src/lib/answer-index";
import { isPrintable, type BankQuestion } from "../../src/lib/question-bank-paper";
import { booksGate, canReadBooks } from "../../src/lib/books-gate";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures += 1;
}

// مصفوفة اختيارات متبدلة: الرقم المخزّن غلط، والنص هو الحكم.
const swapped = resolveCorrectIndex({
  options: ["١٠", "٢٠", "٣٠", "٤٠"],
  answerText: "٣٠",
  stored: 0,
});
check("swapped options resolve by answer text", swapped.index === 2 && swapped.accepted.includes(2));

// اختيارات متطابقة نصًا: المجموعة المقبولة كلها صح.
const twins = resolveCorrectIndex({
  options: ["٥", "٥", "٦", "٧"],
  answerText: "٥",
  stored: 0,
  acceptedIndices: [0, 1],
});
check("duplicate options both accepted", twins.accepted.includes(0) && twins.accepted.includes(1));

// سؤال ناقص ما يظهرش جاهزًا.
const base: BankQuestion = {
  id: "x",
  subject: "فيزياء",
  lesson_key: null,
  topic: null,
  stage: null,
  level: null,
  format: "mcq",
  question: "ما قيمة التسارع؟",
  options: ["١", "٢", "٣", "٤"],
  correct_index: 0,
  model_answer: "١",
  explanation: null,
  marks: 2,
  has_figure: false,
  needs_figure: false,
  figures: [],
  answer_status: "official",
  source: null,
  source_url: null,
  source_page: null,
  row_state: "ready",
};
check("complete question printable", isPrintable(base, true).ok);
check("missing options held", !isPrintable({ ...base, options: ["١", "٢"] }, true).ok);
check("missing answer held", !isPrintable({ ...base, model_answer: null }, true).ok);
check("figure question without figure held", !isPrintable({ ...base, needs_figure: true }, true).ok);
check("held row not printable", !isPrintable({ ...base, row_state: "held" }, true).ok);
check("unconfirmed answer held", !isPrintable({ ...base, answer_confirmed: false }, true).ok);

// بوابة الكتب: الغياب/القيمة الغلط = owner، والطالب العادي بره.
delete process.env.BOOKS_GATE;
check("books gate defaults to owner", booksGate() === "owner");
check("regular student cannot read commercial books", !canReadBooks("student.test@example.com"));
check("anonymous cannot read commercial books", !canReadBooks(null));
process.env.BOOKS_GATE = "something-else";
check("unknown gate value stays owner", booksGate() === "owner");
delete process.env.BOOKS_GATE;

if (failures > 0) process.exit(1);
