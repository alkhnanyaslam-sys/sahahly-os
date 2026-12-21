/**
 * مسح كل أسئلة الامتحان المولّدة ببوابة «الإجابة ضد خطوات الحل».
 *
 * التشغيل: npx tsx scripts/bench/answer-steps-sweep.ts [مجلد التشغيلات]
 *
 * الافتراضي /tmp/qa/runs. بيمشي على كل gen-*.json، بيقرأ كل نموذج وكل سؤال،
 * وبيرن نتيجة auditGeneratedAnswer مع اسم الملف ورقم السؤال والإجابة وآخر قيمة
 * في الخطوات — عشان السجل يبيّن اللي البوابة كانت هتوقفه قبل أي اقتراح بوقف.
 *
 * آخر مسح: 1833 سؤال، 9 إنذارات، كلها عيوب حقيقية.
 */
import fs from "node:fs";
import path from "node:path";
import { auditGeneratedAnswer } from "@/lib/quiz-key-audit";

interface Question {
  number?: number | string;
  text?: string;
  answer?: string;
  solution_steps?: string;
}

interface RunFile {
  subject?: string;
  models?: Array<{ label?: string; questions?: Question[] }>;
}

const DIR = process.argv[2] ?? "/tmp/qa/runs";

function main() {
  if (!fs.existsSync(DIR)) {
    console.error(`مفيش مجلد تشغيلات: ${DIR}`);
    process.exit(2);
  }
  const files = fs
    .readdirSync(DIR)
    .filter((f) => f.startsWith("gen-") && f.endsWith(".json"))
    .sort();

  let questions = 0;
  let findings = 0;
  const byDefect: Record<string, number> = {};

  for (const file of files) {
    let rec: RunFile;
    try {
      rec = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8")) as RunFile;
    } catch {
      continue;
    }
    if (!rec.models) continue;
    for (const model of rec.models) {
      for (const q of model.questions ?? []) {
        questions += 1;
        const found = auditGeneratedAnswer({
          text: q.text ?? "",
          answer: q.answer ?? "",
          solutionSteps: q.solution_steps ?? "",
        });
        for (const f of found) {
          findings += 1;
          byDefect[f.defect] = (byDefect[f.defect] ?? 0) + 1;
          console.log(
            `${file} | ${model.label ?? "?"}:${q.number ?? "?"} | ${rec.subject ?? ""} | ${f.defect} | ${f.evidence}`
          );
        }
      }
    }
  }

  console.log(`\n${questions} questions swept, ${findings} findings`);
  console.log(JSON.stringify(byDefect));
  process.exit(0);
}

main();
