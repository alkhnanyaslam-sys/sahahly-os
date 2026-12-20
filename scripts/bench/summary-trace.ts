/**
 * تتبّع نقاط الملخص على كل الملخصات المولّدة، وحالات حقيقية من الورق.
 * التشغيل: npx tsx scripts/bench/summary-trace.ts
 */
import fs from "node:fs";
import { traceSummaryPoints } from "@/lib/summary-traceability";

const DIR = "/tmp/qa/runs";
const files = fs.readdirSync(DIR).filter((f) => f.startsWith("sum-quick-") && f.endsWith(".json"));

let total = 0;
let traced = 0;
let uncheckable = 0;
let uncertain = 0;
let dropped = 0;
for (const file of files) {
  const rec = JSON.parse(fs.readFileSync(`${DIR}/${file}`, "utf8"));
  const result = rec.result ?? {};
  const points: string[] = [
    ...(result.key_points ?? []),
    ...((result.definitions ?? []).map((d: { term?: string; definition?: string }) => `${d.term ?? ""}: ${d.definition ?? ""}`)),
  ].filter(Boolean);
  if (!points.length) continue;
  const rows = traceSummaryPoints(points, rec.source_text ?? "");
  const ok = rows.filter((r) => r.traced).length;
  const nc = rows.filter((r) => !r.checkable).length;
  total += rows.length;
  traced += ok;
  uncheckable += nc;
  uncertain += rows.filter((r) => r.checkable && r.band === "uncertain").length;
  dropped += rows.filter((r) => r.band === "dropped").length;
  console.log(`${rec.id} ${String(rec.subject).slice(0, 22)}: ${ok}/${rows.length} traced${nc ? `, ${nc} not checkable` : ""}`);
  for (const r of rows.filter((x) => !x.traced && x.checkable).slice(0, 2)) {
    console.log(`   DROP [${r.score}] ${r.point.slice(0, 90)}`);
  }
}
console.log(`\nTOTAL ${total} points | traced ${traced} | uncertain ${uncertain} | dropped ${dropped} | not checkable ${uncheckable}`);
