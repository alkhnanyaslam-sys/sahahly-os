/**
 * اختبار ذاتي لحفظ تقدّم جولة الامتحان محليًا — بلا شبكة ولا قاعدة بيانات.
 * التشغيل: npx tsx scripts/exam-round-progress-selftest.ts
 */
import assert from "node:assert/strict";
import {
  EXAM_ROUND_PROGRESS_MAX_AGE_MS,
  buildExamRoundProgress,
  clearExamRoundProgress,
  examRoundActiveKey,
  examRoundProgressKey,
  loadExamRoundProgress,
  parseExamRoundProgress,
  saveExamRoundProgress,
  type ProgressStorage,
} from "../src/lib/exam-round-progress";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function memoryStorage(): ProgressStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const NOW = 1_800_000_000_000;
const ROUND_ID = "123e4567-e89b-12d3-a456-426614174000";
const QUESTIONS = [
  { id: 1, format: "mcq", question: "س١؟", options: ["أ", "ب", "ج", "د"] },
  { id: 2, format: "mcq", question: "س٢؟", options: ["أ", "ب"] },
];

function sampleProgress(overrides: Partial<Parameters<typeof buildExamRoundProgress>[0]> = {}) {
  const progress = buildExamRoundProgress({
    roundId: ROUND_ID,
    subject: "فيزياء",
    questions: QUESTIONS,
    answers: { "1": 2 },
    startedAt: NOW - 60_000,
    scrollY: 640,
    lastIndex: 1,
    now: NOW,
    ...overrides,
  });
  assert.ok(progress);
  return progress;
}

check("حفظ واسترجاع: إجابات وموضع ووقت بداية بيرجعوا زي ما هما", () => {
  const storage = memoryStorage();
  saveExamRoundProgress(storage, "user-a", sampleProgress());
  const loaded = loadExamRoundProgress(storage, "user-a", NOW + 1000);
  assert.ok(loaded);
  assert.equal(loaded.roundId, ROUND_ID);
  assert.equal(loaded.subject, "فيزياء");
  assert.deepEqual(loaded.answers, { "1": 2 });
  assert.equal(loaded.scrollY, 640);
  assert.equal(loaded.lastIndex, 1);
  assert.equal(loaded.startedAt, NOW - 60_000);
  assert.deepEqual(loaded.questions, QUESTIONS);
});

check("المفتاح مربوط بالمستخدم: طالب تاني على نفس الجهاز مايشوفش التقدّم", () => {
  const storage = memoryStorage();
  saveExamRoundProgress(storage, "user-a", sampleProgress());
  assert.equal(loadExamRoundProgress(storage, "user-b", NOW), null);
  assert.ok(storage.map.has(examRoundActiveKey("user-a")));
  assert.ok(storage.map.has(examRoundProgressKey("user-a", ROUND_ID)));
});

check("إجابة صحيحة/شرح في المدخل بيترموا قبل الحفظ ومابيرجعوش", () => {
  const poisoned = [
    {
      id: 1,
      format: "mcq",
      question: "س١؟",
      options: ["أ", "ب", "ج", "د"],
      correct_index: 2,
      explanation: "لأن كده",
      model_answer: "ج",
    },
  ];
  const progress = sampleProgress({ questions: poisoned, answers: { "1": 0 } });
  const serialized = JSON.stringify(progress);
  assert.ok(!serialized.includes("correct_index"));
  assert.ok(!serialized.includes("explanation"));
  assert.ok(!serialized.includes("model_answer"));
  assert.ok(!serialized.includes("لأن كده"));

  // وحتى لو المحفوظ نفسه اتعدّل يدويًا وحقن مفتاح، الاسترجاع بيرميه.
  const tampered = JSON.stringify({ ...progress, questions: poisoned });
  const parsed = parseExamRoundProgress(tampered, ROUND_ID, NOW);
  assert.ok(parsed);
  assert.ok(!JSON.stringify(parsed).includes("correct_index"));
});

check("إجابات معدّلة: سؤال مش موجود أو خيار بره النطاق بيترموا، السليم بيبقى", () => {
  const progress = sampleProgress({
    answers: { "1": 3, "2": 5, "99": 0, "x": 1 },
  });
  assert.deepEqual(progress.answers, { "1": 3 });
});

check("منتهي الصلاحية (أكتر من ٧ أيام) بيترفض وبيتمسح من التخزين", () => {
  const storage = memoryStorage();
  saveExamRoundProgress(storage, "user-a", sampleProgress());
  const later = NOW + EXAM_ROUND_PROGRESS_MAX_AGE_MS + 1;
  assert.equal(loadExamRoundProgress(storage, "user-a", later), null);
  assert.equal(storage.map.size, 0);
});

check("تالف أو جولة مختلفة عن المؤشر: رفض ومسح، مش تعليق", () => {
  const storage = memoryStorage();
  storage.setItem(examRoundActiveKey("user-a"), ROUND_ID);
  storage.setItem(examRoundProgressKey("user-a", ROUND_ID), "{مش json");
  assert.equal(loadExamRoundProgress(storage, "user-a", NOW), null);
  assert.equal(storage.map.size, 0);

  const other = sampleProgress({ roundId: "123e4567-e89b-12d3-a456-426614174001" });
  assert.equal(parseExamRoundProgress(JSON.stringify(other), ROUND_ID, NOW), null);
});

check("مسح بعد التسليم: المؤشر والبيانات بيروحوا", () => {
  const storage = memoryStorage();
  saveExamRoundProgress(storage, "user-a", sampleProgress());
  clearExamRoundProgress(storage, "user-a", ROUND_ID);
  assert.equal(storage.map.size, 0);
  assert.equal(loadExamRoundProgress(storage, "user-a", NOW), null);
});

check("أسئلة فاسدة الشكل مابتتحفظش أصلًا", () => {
  assert.equal(
    buildExamRoundProgress({
      roundId: ROUND_ID,
      subject: "فيزياء",
      questions: [{ id: 1, question: "س؟", options: ["واحد بس"] }],
      answers: {},
      startedAt: NOW,
      scrollY: 0,
      lastIndex: 0,
      now: NOW,
    }),
    null
  );
  assert.equal(sampleProgress({ lastIndex: 99 }).lastIndex, QUESTIONS.length - 1);
});

console.log(`exam-round-progress selftest: ${passed} checks passed`);
