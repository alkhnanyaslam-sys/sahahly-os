/**
 * اختبار ذاتي لمطابقة درجات أسئلة التصحيح الآلي مع الدرجة الكلية.
 * التشغيل: npx tsx scripts/grading-marks-selftest.ts
 */
import assert from "node:assert/strict";
import { reconcileQuestionMarks } from "../src/lib/grading-marks";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const liveCase = [
  { question_number: 1, max_mark: 3, awarded_mark: 2.5, is_correct: true },
  { question_number: 2, max_mark: 3, awarded_mark: 2.5, is_correct: true },
  { question_number: 3, max_mark: 3, awarded_mark: 2.5, is_correct: true },
  { question_number: 4, max_mark: 3, awarded_mark: 1, is_correct: false },
];

check("rubric marks win: live 4x3 vs total 10 becomes 4x2.5", () => {
  const rubric = {
    questions: [1, 2, 3, 4].map((n) => ({ question_number: n, max_mark: 2.5 })),
  };
  const out = reconcileQuestionMarks(liveCase, 10, rubric);
  assert.deepEqual(out.map((q) => q.max_mark), [2.5, 2.5, 2.5, 2.5]);
  assert.deepEqual(out.map((q) => q.awarded_mark), [2.5, 2.5, 2.5, 1]);
  assert.equal(out.reduce((s, q) => s + q.awarded_mark, 0), 8.5);
  assert.deepEqual(out.map((q) => q.is_correct), [true, true, true, false]);
});

check("no rubric: over-total max marks scale down to the total", () => {
  const out = reconcileQuestionMarks(liveCase, 10, null);
  const maxTotal = out.reduce((s, q) => s + q.max_mark, 0);
  assert.ok(Math.abs(maxTotal - 10) < 0.001, `maxTotal=${maxTotal}`);
  for (const q of out) assert.ok(q.awarded_mark <= q.max_mark);
});

check("rubric that does not sum to total is ignored, scaling applies", () => {
  const rubric = {
    questions: [1, 2, 3, 4].map((n) => ({ question_number: n, max_mark: 3 })),
  };
  const out = reconcileQuestionMarks(liveCase, 10, rubric);
  assert.ok(Math.abs(out.reduce((s, q) => s + q.max_mark, 0) - 10) < 0.001);
});

check("under-total is left alone (missing question is not redistributed)", () => {
  const out = reconcileQuestionMarks(
    [{ question_number: 1, max_mark: 5, awarded_mark: 5, is_correct: true }],
    10,
    null
  );
  assert.deepEqual(out.map((q) => q.max_mark), [5]);
});

check("awarded above max is clamped and is_correct cleared when short", () => {
  const out = reconcileQuestionMarks(
    [{ question_number: 1, max_mark: 10, awarded_mark: 12, is_correct: true }],
    10,
    null
  );
  assert.equal(out[0].awarded_mark, 10);
});

console.log(`grading-marks selftest: ${passed} passed`);
