/**
 * يشغّل الفاحص المستقل (exam-verifier) على النتائج المولّدة المحفوظة،
 * عشان نعرف هو بيمسك إيه فعلًا قبل ما نوصّله بالخط.
 *
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/verify-runs.ts <id,id,...> [maxq]
 */
import { verifyQuestionsSemantically } from "@/lib/exam-verifier";
import fs from "node:fs";
import path from "node:path";

const DIR = "/tmp/qa/runs";
const only = process.argv[2] ? process.argv[2].split(",") : null;
const MAXQ = Number(process.argv[3] ?? 8);

async function main() {
  const files = fs.readdirSync(DIR).filter((f) => f.startsWith("gen-") && f.endsWith(".json"));
  for (const file of files) {
    const rec = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
    if (!rec.models || (only && !only.includes(rec.id))) continue;
    const out = path.join(DIR, `verify-${rec.id}.json`);
    if (fs.existsSync(out)) continue;
    const model = rec.models.find((m: any) => m.label === "أ") ?? rec.models[0];
    const questions = model.questions.slice(0, MAXQ).map((q: any) => ({ text: q.text, answer: q.answer }));
    const started = Date.now();
    const results = await verifyQuestionsSemantically(questions, { subject: rec.subject, concurrency: 2 });
    fs.writeFileSync(
      out,
      JSON.stringify(
        {
          id: rec.id,
          subject: rec.subject,
          stage: rec.stage,
          ms: Date.now() - started,
          verdicts: results.map((r, i) => ({ ...r, q: questions[i].text.slice(0, 300), printed: questions[i].answer.slice(0, 160) })),
        },
        null,
        1
      )
    );
    const counts = results.reduce<Record<string, number>>((acc, r) => {
      acc[r.verdict] = (acc[r.verdict] ?? 0) + 1;
      return acc;
    }, {});
    console.log("verified", rec.id, rec.subject, JSON.stringify(counts));
  }
}

main().then(() => process.exit(0));
