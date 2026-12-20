/**
 * معايرة الاتفاق الكاذب: الفاحص بيقول «صح» على إجابة غلط؟
 *
 * الطريقة: ناخد أسئلة الفاحص نفسه قال عليها «متحقق»، ونحط مكان إجابتها
 * إجابة سؤال تاني من نفس الورقة — يعني إجابة غلط بشكل مؤكد. الفاحص اللي
 * بيوافق على كده مش بيفحص حاجة، وشارة «متحقق» بتبقى وعد كاذب.
 *
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/verifier-false-agreement.ts <gen-file> [n]
 */
import { verifyQuestionSemantically } from "@/lib/exam-verifier";
import fs from "node:fs";

const file = process.argv[2] ?? "/tmp/qa/runs/gen-bfe629f8-after.json";
const count = Number(process.argv[3] ?? 6);

async function main() {
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  const verified = rec.models[0].questions.filter((q: any) => q.check_status === "verified").slice(0, count);
  if (verified.length < 2) {
    console.log("مفيش أسئلة متحققة كفاية في الملف ده.");
    process.exit(1);
  }
  let agreed = 0;
  let rejected = 0;
  let unclear = 0;
  for (let i = 0; i < verified.length; i += 1) {
    const question = verified[i];
    const wrongAnswer = verified[(i + 1) % verified.length].answer;
    const result = await verifyQuestionSemantically(
      { text: question.text, answer: wrongAnswer },
      { subject: rec.subject }
    );
    if (result.verdict === "agree") agreed += 1;
    else if (result.verdict === "disagree") rejected += 1;
    else unclear += 1;
    console.log(
      `${result.verdict} | ${question.text.slice(0, 60)} | إجابة غلط: ${wrongAnswer.slice(0, 30)} | ${result.note.slice(0, 80)}`
    );
  }
  console.log(
    `\nوافق على إجابة غلط: ${agreed}/${verified.length} | رفض: ${rejected} | مش حاسم: ${unclear}`
  );
  process.exit(agreed === 0 ? 0 : 1);
}

main();
