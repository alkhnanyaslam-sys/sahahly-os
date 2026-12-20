/**
 * مسح البنك ومخرجات الكويز على نفس غلط الوحدة (تسلا.متر بدل تسلا.متر²).
 *
 * السبب: المولّد طلّع الغلط مرتين في ٨٨ سؤال كويز. لو طلّعه مرتين هناك،
 * فالغالب طلّعه في مكان تاني، والمسح أرخص من التخمين.
 *
 * التشغيل: npx tsx scripts/bench/unit-sweep.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { findUnitProblems } from "../../src/lib/exam-text-guard";

const PAT = readFileSync(
  process.env.SUPABASE_PAT_FILE ??
    "/home/sandbox/.vault/supabase-pat-for-nazemly-os-3b1e77/password",
  "utf8"
).trim();
const API = "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query";

async function sql(query: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Record<string, unknown>[];
}

async function main() {
  const rows = await sql(
    `select id, subject, question, coalesce(model_answer, '') as model_answer, correct_index, options
     from question_bank where question ilike '%الفيض%' or question ilike '%تسلا%' or model_answer ilike '%تسلا%'`
  );
  let hits = 0;
  for (const row of rows) {
    const options = Array.isArray(row.options) ? (row.options as string[]) : [];
    const idx = typeof row.correct_index === "number" ? row.correct_index : null;
    const answer = String(row.model_answer || (idx !== null ? (options[idx] ?? "") : ""));
    const problems = findUnitProblems({ text: String(row.question ?? ""), answer });
    if (problems.length) {
      hits++;
      console.log(`BANK ${row.id} | ${row.subject} | ${problems[0].found} | ${String(row.question).slice(0, 80)}`);
    }
  }
  console.log(`bank: ${rows.length} rows mention flux/tesla, ${hits} carry the wrong unit as the answer`);

  let quizHits = 0;
  let quizItems = 0;
  for (const file of readdirSync("/tmp/qa/runs").filter((f) => f.startsWith("quiz-") && f.endsWith(".json"))) {
    const rec = JSON.parse(readFileSync(`/tmp/qa/runs/${file}`, "utf8"));
    for (const item of rec.result?.questions ?? []) {
      quizItems++;
      const answer =
        item.format === "mcq" && typeof item.correct_index === "number"
          ? (item.options?.[item.correct_index] ?? "")
          : (item.model_answer ?? "");
      const problems = findUnitProblems({ text: item.question ?? "", answer });
      if (problems.length) {
        quizHits++;
        console.log(`QUIZ ${file} | ${problems[0].found} | ${String(item.question).slice(0, 80)}`);
      }
    }
  }
  console.log(`quiz runs: ${quizItems} items, ${quizHits} carry the wrong unit as the answer`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
