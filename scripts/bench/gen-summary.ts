/**
 * يشغّل مولّد الملخص الحقيقي على نصوص أوراق الوزارة، ويحفظ النتيجة.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/gen-summary.ts <ids> [kind]
 */
import { generateSummary } from "@/lib/gemini";
import fs from "node:fs";

const DIR = "/tmp/qa/runs";
const only = (process.argv[2] ?? "").split(",").filter(Boolean);
const KIND = (process.argv[3] ?? "quick") as "quick" | "simple" | "detailed" | "advanced";

async function main() {
  const papers = JSON.parse(fs.readFileSync("/tmp/qa/papers.json", "utf8"));
  for (const p of papers) {
    if (only.length && !only.includes(p.id)) continue;
    const out = `${DIR}/sum-${KIND}-${p.id}.json`;
    if (fs.existsSync(out)) continue;
    const started = Date.now();
    try {
      const res = await generateSummary({
        kind: KIND,
        sourceKind: "text",
        subject: p.subject,
        topic: null,
        sourceText: p.source_text,
        languageName: "العربية",
        age: p.stage === "ابتدائي" ? 11 : p.stage === "إعدادي" ? 14 : 17,
      });
      fs.writeFileSync(out, JSON.stringify({ id: p.id, subject: p.subject, stage: p.stage, kind: KIND, ms: Date.now() - started, source_text: p.source_text, result: res }, null, 1));
      console.log("summary", KIND, p.id, p.subject, JSON.stringify(res).length, "chars", Date.now() - started, "ms");
    } catch (e: any) {
      fs.writeFileSync(out, JSON.stringify({ id: p.id, subject: p.subject, kind: KIND, error: String(e?.message || e).slice(0, 500) }, null, 1));
      console.log("ERR", KIND, p.id, String(e?.message || e).slice(0, 200));
    }
  }
}
main().then(() => process.exit(0));
