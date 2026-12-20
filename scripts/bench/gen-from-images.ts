/**
 * يشغّل مولّد الامتحانات على صورة صفحة PDF — نفس المسار اللي المدرس بيستخدمه
 * فعلًا (رفع صورة أو ملف)، بدل نص مستخرج بايظ.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/gen-from-images.ts <img>
 */
import { generateParallelExams } from "@/lib/gemini";
import fs from "node:fs";

async function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error("محتاج مسار صورة واحدة على الأقل.");
  const sourceFile = { mimeType: "image/png", base64: fs.readFileSync(files[0]).toString("base64") };
  const started = Date.now();
  const res = await generateParallelExams({ sourceFile, subject: "الفيزياء", modelsCount: 3 });
  fs.writeFileSync("/tmp/qa/runs/gen-bank-images.json", JSON.stringify({ id: "bank-images", subject: "الفيزياء", files, ms: Date.now() - started, ...res }, null, 1));
  console.log("ok", Date.now() - started, "ms", "model", res.model_used, JSON.stringify(res.check_stats));
  console.log("title:", res.title, "| header:", JSON.stringify(res.header));
}
main().then(() => process.exit(0));
