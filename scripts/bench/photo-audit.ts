/**
 * Photo-input audit for the question generators.
 *
 * Runs the real generator functions the platform's routes call, on phone-photo
 * inputs of real book pages / a ministry paper page. Records: accepted? how long
 * it took, what came back, and per-question outcome (so a single question that
 * blocks the run shows up as such).
 *
 * Usage: GEMINI_API_KEY=... npx tsx scripts/bench/photo-audit.ts [ids]
 */
import fs from "node:fs";
import path from "node:path";
import { generateParallelExams, readMaterialPdf, generateQuizQuestions } from "@/lib/gemini";
import { verifyQuizQuestions } from "@/lib/quiz-verify";

const DIR = "/downloads/testcorpus/inputs";
const OUT = "/downloads/testcorpus/runs";
fs.mkdirSync(OUT, { recursive: true });

const CASES = [
  "01_book_p24_photo.jpg",
  "02_book_p59_exercise_photo.jpg",
  "03_book_p26_hard_photo.jpg",
  "04_book_p24_handwriting_photo.jpg",
  "05_paper_amiri_font_photo.jpg",
  "06_book_p24_lowres_photo.jpg",
];

const only = (process.argv[2] ?? "").split(",").filter(Boolean);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`TIMEOUT ${label} after ${ms}ms`)), ms)),
  ]);
}

async function runExam(file: string) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const mime = file.endsWith(".png") ? "image/png" : "image/jpeg";
  const t0 = Date.now();
  const rec: Record<string, unknown> = { input: file, bytes: buf.length, mime };
  console.log(`[exam] start ${file} ${new Date().toISOString()}`);
  try {
    const res = await withTimeout(
      generateParallelExams({
        sourceFile: { mimeType: mime, base64: buf.toString("base64") },
        subject: "الفيزياء",
        modelsCount: 3,
      }),
      240000,
      "exam",
    );
    rec.ok = true;
    rec.ms = Date.now() - t0;
    rec.model_used = res.model_used;
    rec.check_stats = res.check_stats;
    rec.title = res.title;
    rec.header = res.header;
    rec.coverage_note = res.coverage_note;
    rec.models = res.models;
  } catch (e) {
    rec.ok = false;
    rec.ms = Date.now() - t0;
    rec.error = e instanceof Error ? e.message : String(e);
  }
  fs.writeFileSync(path.join(OUT, `exam-${file}.json`), JSON.stringify(rec, null, 1));
  const s = rec.check_stats as Record<string, number> | undefined;
  const qs = (rec.models as { questions?: unknown[] }[] | undefined)?.map((m) => m.questions?.length ?? 0);
  console.log(
    `[exam] ${file} ok=${rec.ok} ${rec.ms}ms model=${rec.model_used ?? "-"} q=${JSON.stringify(qs ?? [])} stats=${JSON.stringify(s ?? {})} ${rec.error ?? ""}`,
  );
  return rec;
}

async function runRead(file: string) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const mime = file.endsWith(".png") ? "image/png" : "image/jpeg";
  const t0 = Date.now();
  const rec: Record<string, unknown> = { input: file };
  try {
    const r = await withTimeout(
      readMaterialPdf({ mimeType: mime, base64: buf.toString("base64") }),
      180000,
      "read",
    );
    rec.ok = true;
    rec.ms = Date.now() - t0;
    rec.readable = r.readable;
    rec.reason = r.reason;
    rec.page_count = r.page_count;
    rec.chars = r.text.length;
    rec.text = r.text;
  } catch (e) {
    rec.ok = false;
    rec.ms = Date.now() - t0;
    rec.error = e instanceof Error ? e.message : String(e);
  }
  fs.writeFileSync(path.join(OUT, `read-${file}.json`), JSON.stringify(rec, null, 1));
  console.log(`[read] ${file} ok=${rec.ok} readable=${rec.readable} chars=${rec.chars} ${rec.error ?? ""} reason=${rec.reason ?? ""}`);
  return rec;
}

async function runQuizFromText(sourceText: string, tag: string, count = 8) {
  const t0 = Date.now();
  const rec: Record<string, unknown> = { tag, sourceChars: sourceText.length };
  try {
    const gen = await withTimeout(
      generateQuizQuestions({
        subject: "الفيزياء",
        topic: null,
        difficulty: "medium",
        questionCount: count,
        languageName: "العربية",
        age: 16,
        formats: ["mcq", "short_answer"],
        sourceText,
      }),
      180000,
      "quiz",
    );
    rec.ms = Date.now() - t0;
    rec.generated = gen.questions.length;
    rec.questions = gen.questions;
    const t1 = Date.now();
    const checked = await withTimeout(verifyQuizQuestions(gen.questions), 180000, "verify");
    rec.verify_ms = Date.now() - t1;
    rec.kept = checked.kept.length;
    rec.dropped = checked.dropped.map((d) => ({ q: d.question.question.slice(0, 90), why: d.reasons }));
    rec.ok = checked.kept.length >= Math.min(3, count);
  } catch (e) {
    rec.ok = false;
    rec.ms = Date.now() - t0;
    rec.error = e instanceof Error ? e.message : String(e);
  }
  fs.writeFileSync(path.join(OUT, `quiz-${tag}.json`), JSON.stringify(rec, null, 1));
  console.log(`[quiz] ${tag} ok=${rec.ok} gen=${rec.generated} kept=${rec.kept} dropped=${(rec.dropped as unknown[] | undefined)?.length ?? 0} ${rec.error ?? ""}`);
  return rec;
}

async function main() {
  const mode = process.env.AUDIT_MODE ?? "all";
  const todo = CASES.filter((c) => (only.length ? only.some((o) => c.startsWith(o)) : true));

  if (mode === "all" || mode === "read") {
    for (const f of todo) {
      await runRead(f);
      await sleep(3000);
    }
  }
  if (mode === "all" || mode === "exam") {
    for (const f of todo) {
      await runExam(f);
      await sleep(6000);
    }
  }
}
main().then(() => process.exit(0));
