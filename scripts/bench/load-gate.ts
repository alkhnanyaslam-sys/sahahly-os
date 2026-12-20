/**
 * بوابة التحميل على ملف صفوف قبل ما يدخل قاعدة البيانات.
 *
 * الاستخدام: npx tsx scripts/bench/load-gate.ts <rows.jsonl> [--out holds.jsonl]
 * الملف: كل سطر صف فيه question و figures و needs_figure (نفس أسماء الأعمدة).
 * المخرجات: عدد الصفوف اللي هتتوقف، والأسباب، والصفوف نفسها في ملف لو اتطلب.
 */
import fs from "node:fs";
import { checkLoadRow } from "@/lib/load-gate";

const input = process.argv[2];
if (!input || !fs.existsSync(input)) {
  console.error("usage: npx tsx scripts/bench/load-gate.ts <rows.jsonl> [--out holds.jsonl]");
  process.exit(2);
}
const outIdx = process.argv.indexOf("--out");
const outPath = outIdx > -1 ? process.argv[outIdx + 1] : null;

const lines = fs.readFileSync(input, "utf8").split("\n").filter((l) => l.trim());
const holds: { row: unknown; reasons: string[] }[] = [];
const byReason = new Map<string, number>();

for (const line of lines) {
  let row: Record<string, unknown>;
  try {
    row = JSON.parse(line);
  } catch {
    holds.push({ row: line.slice(0, 120), reasons: ["سطر مش JSON"] });
    byReason.set("سطر مش JSON", (byReason.get("سطر مش JSON") ?? 0) + 1);
    continue;
  }
  const verdict = checkLoadRow(row);
  if (!verdict.hold) continue;
  holds.push({ row, reasons: verdict.reasons });
  for (const reason of verdict.reasons) byReason.set(reason, (byReason.get(reason) ?? 0) + 1);
}

console.log(`rows: ${lines.length} | would hold: ${holds.length}`);
for (const [reason, count] of [...byReason.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${count}  ${reason}`);
}
if (outPath) {
  fs.writeFileSync(outPath, holds.map((h) => JSON.stringify(h)).join("\n") + "\n");
  console.log(`wrote ${holds.length} held rows to ${outPath}`);
}
process.exit(holds.length > 0 ? 1 : 0);
