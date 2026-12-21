/**
 * Measures where the exam-verifier's time goes when the checker is rate-limited
 * (D4). Only the transport is stubbed: every call returns 429 immediately, so
 * the numbers below are the code's own sleeps and batch arithmetic, not model
 * latency.
 *
 * Usage: npx tsx scripts/bench/verifier-timing.ts
 */
import { verifyQuestionsSemantically } from "@/lib/exam-verifier";

let calls = 0;
let firstCallAt = 0;
const stamps: number[] = [];

(globalThis as unknown as { fetch: unknown }).fetch = async () => {
  calls += 1;
  if (!firstCallAt) firstCallAt = Date.now();
  stamps.push(Date.now() - firstCallAt);
  return new Response(
    JSON.stringify({ error: { code: 429, message: "You exceeded your current quota (stub)" } }),
    { status: 429, headers: { "content-type": "application/json" } },
  );
};

async function measure(n: number, concurrency: number) {
  calls = 0;
  stamps.length = 0;
  const questions = Array.from({ length: n }, (_, i) => ({
    text: `سؤال ${i + 1}: جسم يتحرك بسرعة ثابتة.`,
    answer: `إجابة ${i + 1}`,
  }));
  const t0 = Date.now();
  const verdicts = await verifyQuestionsSemantically(questions, { subject: "الفيزياء", concurrency });
  const ms = Date.now() - t0;
  const allUnverified = verdicts.every((v) => v.verdict === "unverifiable");
  console.log(
    `questions=${n} concurrency=${concurrency} -> ${ms}ms, ${calls} checker calls, all unverifiable=${allUnverified}`,
  );
  console.log(`  call times (ms from first call): ${stamps.join(", ")}`);
  return { n, concurrency, ms, calls };
}

async function main() {
  const out = [];
  out.push(await measure(6, 4));
  out.push(await measure(9, 4));
  out.push(await measure(30, 4));
  console.log("SUMMARY " + JSON.stringify(out));
}

main().then(() => process.exit(0));
