/**
 * سطحين تانيين على نفس الأوراق: الكويز والملخص.
 *
 * الكويز: بنشغّل نفس الفاحص اللي بيشتغل في المنتج (verifyQuizQuestions) وبنقيس
 * كمان إذا كان كل سؤال جاي من نص الورقة فعلًا (checkQuizGrounding).
 *
 * الملخص: مفيش فاحص للملخص في المنتج، فبنقيس أبسط حاجة ممكن تكون غلط: كل نقطة
 * أو تعريف في الملخص، كلماتها المعنوية موجودة في نص الورقة ولا لأ. الملخص
 * اللي بيتكلم عن المنهج كله مش عن الورقة بيبان هنا.
 *
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/quiz-summary-audit.ts [ids]
 */
import fs from "node:fs";
import path from "node:path";
import { verifyQuizQuestions } from "@/lib/quiz-verify";
import { checkQuizGrounding, lexicalOverlap } from "@/lib/quiz-grounding";

const DIR = "/tmp/qa/runs";
const only = process.argv[2] ? process.argv[2].split(",") : null;

interface QuizItem {
  format: string;
  question: string;
  options: string[];
  correct_index: number | null;
  explanation: string;
}

function load(file: string): Record<string, unknown> | null {
  const full = path.join(DIR, file);
  if (!fs.existsSync(full)) return null;
  return JSON.parse(fs.readFileSync(full, "utf8")) as Record<string, unknown>;
}

async function quizRow(id: string) {
  const rec = load(`quiz-${id}.json`);
  if (!rec) return null;
  const sourceText = String(rec.source_text ?? "");
  const items = ((rec.result as { questions?: QuizItem[] })?.questions ?? []) as QuizItem[];
  if (!items.length) return null;

  const verification = await verifyQuizQuestions(items);
  const grounding = await checkQuizGrounding(
    items.map((q, i) => ({ number: i + 1, text: q.question })),
    sourceText
  );
  const ungrounded = grounding.filter((g) => !g.grounded).length;
  return {
    id,
    subject: String(rec.subject ?? ""),
    items: items.length,
    kept: verification.kept.length,
    dropped: verification.dropped.length,
    reasons: verification.dropped.map((d) => d.reasons.join("; ")).slice(0, 4),
    ungrounded,
    minOverlap: Math.min(...grounding.map((g) => g.overlap)).toFixed(2),
  };
}

function summaryRow(id: string) {
  const rec = load(`sum-quick-${id}.json`);
  if (!rec) return null;
  const sourceText = String(rec.source_text ?? "");
  const result = rec.result as Record<string, unknown>;
  const points: string[] = [
    ...((result.key_points as string[]) ?? []),
    ...(((result.definitions as { term?: string; definition?: string }[]) ?? []).map(
      (d) => `${d.term ?? ""} ${d.definition ?? ""}`
    )),
  ].filter(Boolean);
  if (!points.length) return null;
  const overlaps = points.map((p) => lexicalOverlap(p, sourceText));
  const weak = overlaps.filter((o) => o < 0.3).length;
  return {
    id,
    subject: String(rec.subject ?? ""),
    points: points.length,
    weak,
    medianOverlap: overlaps.sort((a, b) => a - b)[Math.floor(overlaps.length / 2)].toFixed(2),
    title: String(result.title ?? ""),
  };
}

async function main() {
  const ids = only ?? fs
    .readdirSync(DIR)
    .filter((f) => f.startsWith("quiz-") && f.endsWith(".json"))
    .map((f) => f.replace(/^quiz-/, "").replace(/\.json$/, ""));

  console.log("surface | id | subject | items | kept | dropped | ungrounded | min overlap");
  for (const id of ids) {
    const row = await quizRow(id);
    if (!row) continue;
    console.log(
      `quiz | ${row.id} | ${row.subject} | ${row.items} | ${row.kept} | ${row.dropped} | ${row.ungrounded} | ${row.minOverlap}`
    );
    if (row.reasons.length) console.log(`   dropped because: ${row.reasons.join(" || ")}`);
  }

  console.log("\nsurface | id | subject | points | weak (overlap<0.3) | median overlap");
  for (const id of ids) {
    const row = summaryRow(id);
    if (!row) continue;
    console.log(
      `summary | ${row.id} | ${row.subject} | ${row.points} | ${row.weak} | ${row.medianOverlap} | ${row.title}`
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
