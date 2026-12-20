/**
 * يشغّل المولّد على صفحات بنك أسئلة حقيقي (صور)، ويحفظ نتيجة كل صفحة.
 * الغرض: نعرف الموديل اللي ولّد فعلًا (الأساسي ولا البديل) ونسبة الفحص لكل صفحة.
 * التشغيل: GEMINI_API_KEY=... npx tsx scripts/bench/gen-bank-pages.ts [max]
 */
import { generateParallelExams } from "@/lib/gemini";
import fs from "node:fs";

const DIR = "/tmp/qa/runs";
const MAX = Number(process.argv[2] ?? 12);
const images = fs
  .readdirSync("/tmp/qa")
  .filter((f) => /^bank-\d+\.png$/.test(f))
  .sort()
  .slice(0, MAX);

async function main() {
  for (const img of images) {
    const TAG = process.env.BANK_TAG || "";
    const out = `${DIR}/bank-${img.replace(".png", "")}${TAG ? "-" + TAG : ""}.json`;
    if (fs.existsSync(out)) continue;
    const started = Date.now();
    try {
      const res = await generateParallelExams({
        sourceFile: { mimeType: "image/png", base64: fs.readFileSync(`/tmp/qa/${img}`).toString("base64") },
        subject: "الفيزياء",
        modelsCount: 3,
      });
      fs.writeFileSync(out, JSON.stringify({ page: img, ms: Date.now() - started, ...res }, null, 1));
      const s = res.check_stats;
      console.log(
        `ok ${img} ${Date.now() - started}ms model=${res.model_used} q=${s.passed + s.verified + s.conceptual + s.unchecked + s.filtered} verified=${s.verified} held=${s.filtered} unver=${s.conceptual + s.unchecked}`
      );
    } catch (e: any) {
      fs.writeFileSync(out, JSON.stringify({ page: img, error: String(e?.message || e).slice(0, 400) }, null, 1));
      console.log("ERR", img, String(e?.message || e).slice(0, 160));
    }
  }
}
main().then(() => process.exit(0));
