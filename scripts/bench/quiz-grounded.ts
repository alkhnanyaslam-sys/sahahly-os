/**
 * يشغّل بوابة المصدر على أسئلة الكويز المولّدة المحفوظة (من غير توليد جديد)،
 * عشان نقيس الفرق: قبل البوابة كام سؤال كان من بره المادة، وبعدها كام واحد فضل.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/quiz-grounded.ts
 */
import { checkQuizGrounding, lexicalOverlap } from "@/lib/quiz-grounding";
import fs from "node:fs";

const DIR = "/tmp/qa/runs";

async function main() {
  const files = fs.readdirSync(DIR).filter((f) => /^quiz-.*\.json$/.test(f));
  const only = (process.argv[2] ?? "").split(",").filter(Boolean);
  const chosen = only.length ? files.filter((f) => only.some((k) => f.includes(k))) : files;
  let total = 0;
  let kept = 0;
  for (const file of chosen) {
    const rec = JSON.parse(fs.readFileSync(`${DIR}/${file}`, "utf8"));
    if (!rec.result) continue;
    const questions = rec.result.questions ?? [];
    const results = await checkQuizGrounding(
      questions.map((q: any) => ({ number: q.number, question: q.question })),
      rec.source_text
    );
    const grounded = results.filter((r) => r.grounded).length;
    total += questions.length;
    kept += grounded;
    console.log(
      `${rec.subject}: ${grounded}/${questions.length} من المادة | متوسط التغطية ${(
        results.reduce((a, r) => a + r.overlap, 0) / results.length
      ).toFixed(2)}`
    );
    for (let i = 0; i < questions.length; i += 1) {
      if (!results[i].grounded) {
        console.log(`   ✗ ${questions[i].question.slice(0, 70)} | ${results[i].reason.slice(0, 50)}`);
      }
    }
  }
  console.log(`\nالإجمالي: ${kept}/${total} سؤال فضل بعد بوابة المصدر (${((kept / total) * 100).toFixed(0)}%)`);
}

main().then(() => process.exit(0));
