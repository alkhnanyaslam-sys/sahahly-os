/**
 * Fault injection for the "one bad question kills the run" behaviour (D5, D7).
 *
 * Only the network is stubbed: every other line is the platform's own code.
 * We return a Gemini-shaped response whose questions are almost all fine and
 * exactly one is malformed, then see what generateParallelExams / the quiz
 * verifier do with it.
 *
 * Usage: npx tsx scripts/bench/fault-inject.ts
 */
import { generateParallelExams, generateQuizQuestions } from "@/lib/gemini";
import { verifyQuizQuestions } from "@/lib/quiz-verify";

type GeminiText = { text: string };

function geminiResponse(text: string) {
  return {
    candidates: [{ content: { parts: [{ text }], role: "model" }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
    modelVersion: "stub",
  };
}

let queue: Array<{ status?: number; body: unknown }> = [];
const calls: string[] = [];

// Only the transport is replaced.
(globalThis as unknown as { fetch: unknown }).fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  calls.push(`${init?.method ?? "GET"} ${url.replace(/key=[^&]+/, "key=***")}`);
  const next = queue.shift() ?? { status: 500, body: { error: { code: 500, message: "no stubbed response left" } } };
  const status = next.status ?? 200;
  return new Response(JSON.stringify(next.body), {
    status,
    headers: { "content-type": "application/json" },
  });
};

const goodQuestion = (n: number) => ({
  number: n,
  text: `سؤال رقم ${n}: تحرك جسم بسرعة 5 م/ث لمدة 4 ثوانٍ. فما الإزاحة المقطوعة؟`,
  marks: 2,
  answer: "20 مترًا",
  solution_steps: "ف = ع × ن = 5 × 4 = 20 مترًا",
});

const examPayload = (bad?: (q: Record<string, unknown>) => void) => {
  const qs = [goodQuestion(1), goodQuestion(2), goodQuestion(3)];
  if (bad) bad(qs[2] as unknown as Record<string, unknown>);
  const models = ["أ", "ب", "ج"].map((label) => ({ label, questions: qs.map((q) => ({ ...q })) }));
  return {
    title: "فيزياء - الحركة في خط مستقيم",
    coverage_note: "",
    header: { school: "", term: "", class_name: "الصف الأول الثانوي", subject: "الفيزياء", duration: "", date: "", extra_lines: [] },
    models,
  };
};

async function caseExam(name: string, payload: unknown, expect: "throw" | "ok", raw?: string) {
  const body = raw !== undefined ? raw : JSON.stringify(payload);
  queue = [{ body: geminiResponse(body) }, { body: geminiResponse(JSON.stringify({ items: [] })) }];
  calls.length = 0;
  const t0 = Date.now();
  try {
    const res = await generateParallelExams({ sourceText: "امتحان فيزياء: 3 أسئلة", subject: "الفيزياء", modelsCount: 3 });
    const qs = res.models.map((m) => m.questions.length);
    const statuses = res.models[0].questions.map((q) => q.check_status);
    const notes = res.models[0].questions.map((q) => q.check_note ?? "").filter(Boolean);
    const ok = expect === "ok";
    console.log(`${ok ? "PASS" : "FAIL"} ${name}: completed in ${Date.now() - t0}ms, questions per model ${JSON.stringify(qs)}, statuses ${JSON.stringify(statuses)}`);
    if (notes.length) console.log(`   note: ${notes[0].slice(0, 160)}`);
    if (res.coverage_note) console.log(`   coverage_note: ${res.coverage_note.slice(0, 160)}`);
    return { name, expect, threw: false, ms: Date.now() - t0, questions: qs, statuses };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const ok = expect === "throw";
    console.log(`${ok ? "PASS" : "FAIL"} ${name}: threw after ${Date.now() - t0}ms -> ${msg}`);
    return { name, expect, threw: true, ms: Date.now() - t0, error: msg };
  }
}

async function caseQuizVerify(name: string, failSolver: boolean) {
  queue = failSolver
    ? [{ status: 429, body: { error: { code: 429, message: "quota exceeded (stub)" } } }]
    : [{ body: geminiResponse(JSON.stringify({ solutions: [{ id: 1, index: 1, value: "20" }] })) }];
  calls.length = 0;
  const items = [
    { format: "mcq", question: "تحرك جسم بسرعة 5 م/ث لمدة 4 ثوانٍ. فما الإزاحة؟", options: ["10 م", "20 م", "25 م", "40 م"], correct_index: 1, explanation: "" },
    { format: "mcq", question: "جسم ساكن بدأ يتحرك بعجلة 2 م/ث². فما سرعته بعد 3 ثوانٍ؟", options: ["2 م/ث", "6 م/ث", "9 م/ث", "12 م/ث"], correct_index: 1, explanation: "" },
  ];
  try {
    const r = await verifyQuizQuestions(items);
    console.log(`INFO ${name}: returned kept=${r.kept.length} dropped=${r.dropped.length}`);
    return { name, threw: false, kept: r.kept.length, dropped: r.dropped.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`PASS ${name}: threw -> ${msg}`);
    return { name, threw: true, error: msg };
  }
}

async function caseQuizGenerate(name: string, payload: unknown) {
  queue = [{ body: geminiResponse(JSON.stringify(payload)) }];
  calls.length = 0;
  try {
    const r = await generateQuizQuestions({
      subject: "الفيزياء", topic: null, difficulty: "medium", questionCount: 3,
      languageName: "العربية", age: 16, formats: ["mcq"], sourceText: null,
    });
    console.log(`FAIL ${name}: completed with ${r.questions.length} questions`);
    return { name, threw: false, n: r.questions.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`PASS ${name}: threw -> ${msg}`);
    return { name, threw: true, error: msg };
  }
}

/** D7 after the fix: a failed checker call loses its batch, not the whole quiz. */
async function caseQuizVerifyPartial() {
  const items = Array.from({ length: 12 }, (_, i) => ({
    format: "mcq" as const,
    question: `سؤال ${i + 1}: جسم يتحرك بسرعة ${i + 1} م/ث لمدة 4 ثوانٍ. فما الإزاحة؟`,
    options: [`${(i + 1) * 2} م`, `${(i + 1) * 4} م`, `${(i + 1) * 6} م`, `${(i + 1) * 8} م`],
    correct_index: 1,
    explanation: "",
  }));
  // First solver batch fails outright; second batch answers its 8 questions (ids 9..12? no: batch 1 = 1..8, batch 2 = 9..12).
  queue = [
    { status: 429, body: { error: { code: 429, message: "quota exceeded (stub)" } } },
    { status: 429, body: { error: { code: 429, message: "quota exceeded (stub)" } } },
    { body: geminiResponse(JSON.stringify({ solutions: [9, 10, 11, 12].map((id) => ({ id, index: 1, value: "" })) })) },
  ];
  calls.length = 0;
  try {
    const r = await verifyQuizQuestions(items);
    console.log(`D7 partial: returned kept=${r.kept.length} dropped=${r.dropped.length} (12 questions, first batch's checker failed)`);
    return { name: "D7 partial", threw: false, kept: r.kept.length, dropped: r.dropped.length };
  } catch (e) {
    console.log(`D7 partial: THREW -> ${e instanceof Error ? e.message : String(e)}`);
    return { name: "D7 partial", threw: true };
  }
}

async function main() {
  const out: unknown[] = [];
  out.push(await caseExam("D5 control: three clean questions", examPayload(), "ok"));
  out.push(await caseExam("D5a: one question's marks as text", examPayload((q) => { q.marks = "درجتان"; }), "ok"));
  out.push(await caseExam("D5b: one question missing its answer", examPayload((q) => { delete q.answer; }), "ok"));
  out.push(await caseExam("D5c: one question number as Arabic-Indic string", examPayload((q) => { q.number = "٣"; }), "ok"));
  const full = JSON.stringify(examPayload());
  out.push(await caseExam("D5f: response truncated mid-third-model", null, "ok", full.slice(0, Math.floor(full.length * 0.72))));

  out.push(await caseQuizVerify("D7 control: solver answers", false));
  out.push(await caseQuizVerify("D7: solver call fails (429)", true));
  out.push(await caseQuizVerifyPartial());

  const quiz = (options: string[], correct: number) => ({
    questions: [
      { format: "mcq", question: "تحرك جسم بسرعة 5 م/ث لمدة 4 ثوانٍ. فما الإزاحة؟", options: ["10 م", "20 م", "25 م", "40 م"], correct_index: 1, explanation: "ف=ع×ن=20", model_answer: "", scoring_points: [] },
      { format: "mcq", question: "جسم ساكن بدأ يتحرك بعجلة 2 م/ث². فما سرعته بعد 3 ثوانٍ؟", options: ["2 م/ث", "6 م/ث", "9 م/ث", "12 م/ث"], correct_index: 1, explanation: "ع=ج×ن=6", model_answer: "", scoring_points: [] },
      { format: "mcq", question: "سؤال ثالث عن الإزاحة.", options, correct_index: correct, explanation: "شرح", model_answer: "", scoring_points: [] },
    ],
  });
  out.push(await caseQuizGenerate("D5d quiz control: three clean questions", quiz(["1 م", "2 م", "3 م", "4 م"], 0)));
  out.push(await caseQuizGenerate("D5e quiz: one question with five options", quiz(["1 م", "2 م", "3 م", "4 م", "5 م"], 0)));

  console.log("\nSUMMARY " + JSON.stringify(out, null, 1));
}

main().then(() => process.exit(0));
