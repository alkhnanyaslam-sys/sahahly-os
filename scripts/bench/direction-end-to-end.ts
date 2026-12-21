/**
 * End to end, offline: the real input-01 payload (three displacement questions
 * whose steps are written "المسافة المقطوعة = 50 + 30") must come out
 * printable, and the independent verifier must not be called at all - the
 * arithmetic gate now answers them itself.
 *
 * Usage: GEMINI_API_KEY=test npx tsx scripts/bench/direction-end-to-end.ts
 */
import { generateParallelExams } from "@/lib/gemini";
import { readFileSync } from "node:fs";

const run = JSON.parse(readFileSync("/downloads/testcorpus/runs/exam-01_book_p24_photo.jpg.json", "utf8"));
const exam = {
  title: run.title,
  coverage_note: run.coverage_note,
  header: run.header,
  models: run.models.map((m: { label: string; questions: unknown[] }) => ({ label: m.label, questions: m.questions })),
};

let calls = 0;
(globalThis as unknown as { fetch: unknown }).fetch = async () => {
  calls += 1;
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(exam) }], role: "model" }, finishReason: "STOP", index: 0 }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
};

async function main() {
  const res = await generateParallelExams({ sourceText: "صفحة من كتاب الفيزياء", subject: "الفيزياء", modelsCount: 1 });
  const questions = res.models.flatMap((m) => m.questions);
  console.log("statuses:", JSON.stringify(questions.map((q) => q.check_status)));
  console.log("stats:", JSON.stringify(res.check_stats));
  console.log("fetch calls:", calls, "(1 = generation only, no verifier)");
  for (const q of questions) console.log("verification_note:", q.verification_note ?? "(none)");
  const printable = questions.filter((q) => q.check_status !== "needs_review").length;
  const ok = printable === questions.length && calls === 1;
  console.log(ok ? "PASS: all three print, no verifier call" : `FAIL: ${printable}/${questions.length} printable, ${calls} calls`);
  process.exit(ok ? 0 : 1);
}
main();
