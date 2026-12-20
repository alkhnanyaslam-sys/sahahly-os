import { generateParallelExams } from "@/lib/gemini";
import fs from "node:fs";
import path from "node:path";

const FIX = "/tmp/qa/papers.json";
const OUT = "/tmp/qa/runs";
const MODEL = process.env.BENCH_MODEL || "";
const ONLY = process.env.BENCH_ONLY || "";
const COUNT = Number(process.env.BENCH_MODELS || 3);

type Fix = { id: string; subject: string; stage: string | null; year: number | null; n_items: number; source_text: string };

async function main() {
  const fixtures: Fix[] = JSON.parse(fs.readFileSync(FIX, "utf8"));
  const todo = fixtures.filter((f) => (ONLY ? ONLY.split(",").includes(f.id) : true));
  for (const f of todo) {
    const TAG = process.env.BENCH_TAG || "";
    const out = path.join(OUT, `gen-${f.id}${TAG ? "-" + TAG : ""}${MODEL ? "-" + MODEL.replace(/[^a-z0-9.]/gi, "") : ""}.json`);
    if (fs.existsSync(out)) { console.log("skip", f.id); continue; }
    const t0 = Date.now();
    try {
      const res = await generateParallelExams({
        sourceText: f.source_text,
        subject: f.subject,
        modelsCount: COUNT,
        modelOverride: MODEL || undefined,
      });
      const rec = { id: f.id, subject: f.subject, stage: f.stage, year: f.year, n_items: f.n_items,
        source_text: f.source_text, ms: Date.now() - t0, model_used: res.model_used,
        check_stats: res.check_stats, title: res.title, coverage_note: res.coverage_note,
        header: res.header, models: res.models };
      fs.writeFileSync(out, JSON.stringify(rec, null, 1));
      console.log("ok", f.id, f.subject, "ms", rec.ms, "model", res.model_used, JSON.stringify(res.check_stats));
    } catch (e: any) {
      fs.writeFileSync(out, JSON.stringify({ id: f.id, subject: f.subject, error: String(e?.message || e), ms: Date.now() - t0 }, null, 1));
      console.log("ERR", f.id, String(e?.message || e).slice(0, 200));
    }
  }
}
main().then(() => process.exit(0));
