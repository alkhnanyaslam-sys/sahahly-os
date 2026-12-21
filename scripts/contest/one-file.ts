/**
 * ملف واحد من أوله لآخره: قراءة → تصنيف → جودة → أسئلة.
 *
 * الغرض إثبات السلسلة على ملف حقيقي قبل أي طابور أو واجهة. بيشتغل بلا قاعدة
 * بيانات، فمش بيكتب أي صف في الإنتاج:
 *
 *   npx tsx scripts/contest/one-file.ts --file /path/to/notes.pdf
 *   npx tsx scripts/contest/one-file.ts --file notes.pdf --json
 *
 * الملفات المدعومة: PDF وصور. الحد 15 ميجابايت للإرسال المضمّن.
 */
import fs from "node:fs";
import path from "node:path";
import { readDocument } from "../../src/lib/contest/pipeline";
import { classifyDocument, assessQuality } from "../../src/lib/contest/ai";
import { generateContestQuiz } from "../../src/lib/contest/quiz";

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function argValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

async function main() {
  const filePath = argValue("--file");
  const asJson = process.argv.includes("--json");

  if (!filePath) {
    console.error("استخدم: npx tsx scripts/contest/one-file.ts --file /path/to/file.pdf");
    process.exit(2);
  }
  if (!fs.existsSync(filePath)) {
    console.error(`الملف مش موجود: ${filePath}`);
    process.exit(2);
  }

  const mimeType = MIME_BY_EXT[path.extname(filePath).toLowerCase()];
  if (!mimeType) {
    console.error("النوع مش مدعوم. المسموح: PDF أو JPG أو PNG أو WebP.");
    process.exit(2);
  }

  const buffer = fs.readFileSync(filePath);
  const log = (stage: string, detail: string) => {
    if (!asJson) console.log(`[${stage}] ${detail}`);
  };

  log("file", `${path.basename(filePath)} · ${(buffer.byteLength / 1024).toFixed(0)} كيلوبايت · ${mimeType}`);

  const read = await readDocument({ mimeType, buffer });
  log("extract", `${read.ok ? "ok" : "failed"} · ${read.detail}`);
  if (!read.ok) {
    console.error(`القراءة فشلت: ${read.detail}`);
    process.exit(1);
  }

  const classification = await classifyDocument({ text: read.text });
  log(
    "classify",
    `${classification.subject ?? "بلا مادة"} · ${classification.chapter ?? "بلا فصل"} · ${classification.lesson ?? "بلا درس"} · ثقة ${Math.round(classification.confidence * 100)}%`
  );

  const quality = await assessQuality({ text: read.text });
  log("quality", `${Math.round(quality.quality_score)} من 100 · وضوح ${Math.round(quality.clarity)} · اكتمال ${Math.round(quality.completeness)}`);

  const quiz = await generateContestQuiz({
    text: read.text,
    subject: classification.subject,
    chapter: classification.chapter,
    lesson: classification.lesson,
    qualityScore: quality.quality_score,
  });
  log("quiz", `${quiz.questions.length} سؤالًا مقبولًا من ${quiz.requested} مطلوب · ${quiz.dropped.length} مرفوضًا`);
  for (const dropped of quiz.dropped) {
    log("quiz:dropped", `${dropped.stem} — ${dropped.reason}`);
  }

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          file: path.basename(filePath),
          classification,
          quality,
          requested: quiz.requested,
          accepted: quiz.questions.length,
          dropped: quiz.dropped,
          questions: quiz.questions,
        },
        null,
        2
      )
    );
  } else {
    quiz.questions.slice(0, 3).forEach((question, index) => {
      console.log(`\n${index + 1}) ${question.stem}`);
      question.options.forEach((option, optionIndex) => {
        const mark = optionIndex === question.correct_index ? "✔" : " ";
        console.log(`   ${mark} ${option}`);
      });
      console.log(`   الشرح: ${question.explanation}`);
    });
  }

  if (quiz.questions.length === 0) {
    console.error("\nمفيش سؤال مقبول: الملف مش كافي أو المخرجات ما عدّتش التحقق.");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
