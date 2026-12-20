/**
 * بوابة النص الشرعي على مخرجات سطح الكويز الحقيقية.
 *
 * الكويز بيتولّد من أوراق التربية الدينية، وبيسأل عن آيات وأحاديث: آية بفراغ،
 * معنى كلمة قرآنية، إكمال حديث. مفيش حاجة في مسار الكويز بتفحص الاقتباس،
 * والبواية اتبنت للامتحانات. السكربت ده بيشغّلها على اللي اتولّد فعلًا.
 *
 * التشغيل: npx tsx scripts/bench/scripture-on-quiz.ts <id,id>
 */
import fs from "node:fs";
import { checkScripture } from "@/lib/exam-scripture-guard";

const DIR = "/tmp/qa/runs";
const ids = (process.argv[2] ?? "").split(",").filter(Boolean);
const corpus = fs.existsSync("/tmp/quran-uthmani.txt")
  ? fs.readFileSync("/tmp/quran-uthmani.txt", "utf8")
  : null;

interface Item {
  format: string;
  question: string;
  options?: string[];
  correct_index?: number | null;
  model_answer?: string;
}

for (const id of ids) {
  const path = `${DIR}/quiz-${id}.json`;
  if (!fs.existsSync(path)) continue;
  const rec = JSON.parse(fs.readFileSync(path, "utf8"));
  const items = (rec.result?.questions ?? []) as Item[];
  console.log(`\n=== ${id} ${rec.subject} (corpus: ${corpus ? "loaded" : "MISSING"})`);
  items.forEach((item, i) => {
    const answer =
      item.format === "mcq" && typeof item.correct_index === "number"
        ? (item.options?.[item.correct_index] ?? "")
        : (item.model_answer ?? "");
    const verdict = checkScripture(item.question, answer, corpus);
    const mark = verdict.publishable ? "pass" : "HOLD";
    console.log(`  ${i + 1}. ${mark} checked=${verdict.checked} | ${item.question.slice(0, 70)}`);
    if (!verdict.publishable || verdict.note) console.log(`      ${verdict.note}`);
  });
}
