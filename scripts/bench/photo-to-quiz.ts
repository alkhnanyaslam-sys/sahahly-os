/**
 * The student's real path, end to end, with a real model:
 *   phone photo -> readMaterialPdf -> generateQuizQuestions -> transform gate
 *   -> verifyQuizQuestions -> checkQuizGrounding
 * then one repair call on a produced question (regenerateQuestion).
 *
 * Usage: GEMINI_API_KEY=... npx tsx scripts/bench/photo-to-quiz.ts <ids> [count]
 */
import fs from "node:fs";
import path from "node:path";
import { readMaterialPdf, generateQuizQuestions, regenerateQuestion } from "@/lib/gemini";
import { verifyQuizQuestions } from "@/lib/quiz-verify";
import { checkQuizGrounding } from "@/lib/quiz-grounding";
import { gateTransformedStatement } from "@/lib/exam-transform-guard";

const DIR = "/downloads/testcorpus/inputs";
const OUT = "/downloads/testcorpus/runs";
const ids = (process.argv[2] ?? "01").split(",").filter(Boolean);
const COUNT = Number(process.argv[3] ?? 6);

const CASES: Record<string, string> = {
  "01": "01_book_p24_photo.jpg",
  "02": "02_book_p59_exercise_photo.jpg",
  "04": "04_book_p24_handwriting_photo.jpg",
  "05": "05_paper_amiri_font_photo.jpg",
  "06": "06_book_p24_lowres_photo.jpg",
};

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`TIMEOUT ${label} ${ms}ms`)), ms)),
  ]);
}

async function run(id: string) {
  const file = CASES[id];
  if (!file) throw new Error(`unknown case ${id}`);
  const buf = fs.readFileSync(path.join(DIR, file));
  const rec: Record<string, unknown> = { id, file, bytes: buf.length };
  const t0 = Date.now();

  const reuse = (process.env.REUSE_READ ?? "").trim();
  const read = reuse
    ? (JSON.parse(fs.readFileSync(reuse, "utf8")) as { readable: boolean; text: string; reason?: string })
    : await withTimeout(
        readMaterialPdf({ mimeType: "image/jpeg", base64: buf.toString("base64") }),
        120000,
        "read",
      );
  rec.read_ms = Date.now() - t0;
  console.log(`[${id}] read done ${rec.read_ms}ms readable=${read.readable} chars=${read.text.length}`);
  rec.readable = read.readable;
  rec.chars = read.text.length;
  rec.read_text = read.text;
  if (!read.readable || read.text.trim().length < 40) {
    rec.outcome = "read failed - the route answers 422 scanned";
    console.log(`[${id}] read failed: ${read.reason}`);
    fs.writeFileSync(path.join(OUT, `chain-${id}.json`), JSON.stringify(rec, null, 1));
    return;
  }

  const t1 = Date.now();
  const gen = await withTimeout(
    generateQuizQuestions({
      subject: "الفيزياء",
      topic: null,
      difficulty: "medium",
      questionCount: COUNT,
      languageName: "العربية",
      age: 16,
      formats: ["mcq"],
      sourceText: read.text,
    }),
    180000,
    "generate",
  );
  rec.generate_ms = Date.now() - t1;
  console.log(`[${id}] generate done ${rec.generate_ms}ms questions=${gen.questions.length}`);
  rec.generated = gen.questions.length;

  // the route's transform gate, then the answer-key check
  const gated = gen.questions.filter((q) => {
    const verdict = gateTransformedStatement(
      { question: q.question, options: q.options, correct_index: q.correct_index, model_answer: q.model_answer ?? undefined },
      read.text,
      null,
    );
    return verdict.outcome === "pass";
  });
  rec.gated = gen.questions.length - gated.length;

  const t2 = Date.now();
  const checked = await withTimeout(verifyQuizQuestions(gated), 180000, "verify");
  rec.verify_ms = Date.now() - t2;
  console.log(`[${id}] verify done ${rec.verify_ms}ms kept=${checked.kept.length} dropped=${checked.dropped.length}`);
  rec.verified = checked.kept.length;
  rec.dropped = checked.dropped.map((d) => ({ q: d.question.question.slice(0, 80), why: d.reasons }));

  const t3 = Date.now();
  const grounding = await withTimeout(
    checkQuizGrounding(checked.kept.map((q, i) => ({ number: i + 1, text: q.question })), read.text),
    120000,
    "grounding",
  );
  rec.grounding_ms = Date.now() - t3;
  console.log(`[${id}] grounding done ${rec.grounding_ms}ms`);
  const final = checked.kept.filter((_, i) => grounding[i]?.grounded !== false);
  rec.grounded_out = checked.kept.length - final.length;
  rec.final = final.length;
  rec.ms = Date.now() - t0;
  rec.questions = final;

  // the route throws when fewer than 3 survive
  rec.outcome = final.length >= 3 ? "quiz would be created" : "route would answer 502 (fewer than 3)";

  // one repair call on the first surviving question, the way repair-exam-question does it
  if (final.length > 0) {
    const q = final[0]!;
    const t4 = Date.now();
    try {
      const repaired = await withTimeout(
        regenerateQuestion({
          sourceFile: { mimeType: "image/jpeg", base64: buf.toString("base64") },
          subject: "الفيزياء",
          label: "أ",
          question: {
            number: 1,
            text: q.question,
            marks: 2,
            answer: q.model_answer || (q.correct_index !== null ? q.options[q.correct_index] ?? "" : ""),
            solution_steps: q.explanation ?? "",
          },
          problem: "الفحص الحسابي لقى تناقض في الأرقام.",
        }),
        120000,
        "repair",
      );
      rec.repair_ms = Date.now() - t4;
      rec.repair_ok = Boolean(repaired);
      rec.repair_text = repaired?.text ?? null;
    } catch (e) {
      rec.repair_ms = Date.now() - t4;
      rec.repair_ok = false;
      rec.repair_error = e instanceof Error ? e.message : String(e);
    }
  }

  fs.writeFileSync(path.join(OUT, `chain-${id}.json`), JSON.stringify(rec, null, 1));
  console.log(
    `[${id}] read ${rec.read_ms}ms (${rec.chars} chars) -> generated ${rec.generated} -> gate removed ${rec.gated} -> verified ${rec.verified} (dropped ${checked.dropped.length}) -> grounded out ${rec.grounded_out} -> FINAL ${final.length} | ${rec.outcome} | repair ${rec.repair_ok ? "ok" : "FAILED"} | total ${rec.ms}ms`,
  );
}

async function main() {
  for (const id of ids) {
    try {
      await run(id);
    } catch (e) {
      console.log(`[${id}] ERROR ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
main().then(() => process.exit(0));
