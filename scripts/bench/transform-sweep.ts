/**
 * بوابة التحويل على كل الكويزات المولّدة: كام سؤال إعادة صياغة لعبارة من الورقة.
 * التشغيل: npx tsx scripts/bench/transform-sweep.ts
 */
import fs from "node:fs";
import { gateTransformedStatement } from "@/lib/exam-transform-guard";

const DIR = "/tmp/qa/runs";
let items = 0;
let review = 0;
const byFile: Record<string, { items: number; review: number }> = {};

for (const file of fs.readdirSync(DIR).filter((f) => f.startsWith("quiz-") && f.endsWith(".json"))) {
  const rec = JSON.parse(fs.readFileSync(`${DIR}/${file}`, "utf8"));
  const source = rec.source_text ?? "";
  for (const item of rec.result?.questions ?? []) {
    items += 1;
    const v = gateTransformedStatement(
      { question: item.question, options: item.options, correct_index: item.correct_index, model_answer: item.model_answer },
      source
    );
    byFile[file] ??= { items: 0, review: 0 };
    byFile[file].items += 1;
    if (v.outcome !== "pass") {
      review += 1;
      byFile[file].review += 1;
      console.log(`${file} | ${v.outcome} ${v.score} | ${item.question.slice(0, 80)}`);
    }
  }
}

console.log(`\n${items} generated items, ${review} flagged for review`);
