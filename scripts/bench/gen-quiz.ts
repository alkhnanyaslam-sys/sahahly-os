/**
 * يشغّل مولّد الكويز الحقيقي على نصوص أوراق الوزارة، ويحفظ النتيجة.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/gen-quiz.ts <ids> [count]
 */
import { generateQuizQuestions } from "@/lib/gemini";
import fs from "node:fs";

const DIR = "/tmp/qa/runs";
const only = (process.argv[2] ?? "").split(",").filter(Boolean);
const COUNT = Number(process.argv[3] ?? 8);

async function main() {
  const papers = JSON.parse(fs.readFileSync("/tmp/qa/papers.json", "utf8"));
  for (const p of papers) {
    if (only.length && !only.includes(p.id)) continue;
    const TAG = process.env.QUIZ_TAG || "";
    const out = `${DIR}/quiz-${p.id}${TAG ? "-" + TAG : ""}.json`;
    if (fs.existsSync(out)) continue;
    const started = Date.now();
    try {
      const res = await generateQuizQuestions({
        subject: p.subject,
        topic: null,
        difficulty: "medium",
        questionCount: COUNT,
        languageName: "العربية",
        age: p.stage === "ابتدائي" ? 11 : p.stage === "إعدادي" ? 14 : 17,
        formats: ["mcq", "short_answer"],
        sourceText: p.source_text,
      });
      fs.writeFileSync(out, JSON.stringify({ id: p.id, subject: p.subject, stage: p.stage, ms: Date.now() - started, source_text: p.source_text, result: res }, null, 1));
      console.log("quiz", p.id, p.subject, (res.questions ?? []).length, "questions", Date.now() - started, "ms");
    } catch (e: any) {
      fs.writeFileSync(out, JSON.stringify({ id: p.id, subject: p.subject, error: String(e?.message || e).slice(0, 500) }, null, 1));
      console.log("ERR", p.id, String(e?.message || e).slice(0, 200));
    }
  }
}
main().then(() => process.exit(0));
