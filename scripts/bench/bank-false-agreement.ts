/**
 * الاتفاق الكاذب على بنك أسئلة حقيقي: ناخد أسئلة الفاحص قال عليها «متحقق» في
 * تشغيل صفحات البنك، ونحط مكان إجابتها إجابة سؤال تاني — غلط أكيد — ونسأله تاني.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/bank-false-agreement.ts [n]
 */
import { verifyQuestionSemantically } from "@/lib/exam-verifier";
import fs from "node:fs";

const N = Number(process.argv[2] ?? 8);
const DIR = "/tmp/qa/runs";

const verified: Array<{ text: string; answer: string; subject: string; page: string }> = [];
for (const f of fs.readdirSync(DIR).filter((x) => /^bank-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8"));
  for (const m of d.models ?? []) {
    for (const q of m.questions ?? []) {
      if (q.check_status === "verified") verified.push({ text: q.text, answer: q.answer, subject: "الفيزياء", page: f });
    }
  }
}

async function main() {
  const sample = verified.slice(0, N);
  if (sample.length < 2) {
    console.log("مفيش أسئلة متحققة كفاية.");
    process.exit(1);
  }
  let agreed = 0;
  let rejected = 0;
  let unclear = 0;
  for (let i = 0; i < sample.length; i += 1) {
    const q = sample[i];
    const wrong = sample[(i + 1) % sample.length].answer;
    const r = await verifyQuestionSemantically({ text: q.text, answer: wrong }, { subject: q.subject });
    if (r.verdict === "agree") agreed += 1;
    else if (r.verdict === "disagree") rejected += 1;
    else unclear += 1;
    console.log(`${r.verdict} | ${q.page} | ${q.text.slice(0, 55)} | غلط: ${wrong.slice(0, 30)}`);
  }
  console.log(`\nوافق على إجابة غلط: ${agreed}/${sample.length} | رفض: ${rejected} | مش حاسم: ${unclear}`);
}

main();
