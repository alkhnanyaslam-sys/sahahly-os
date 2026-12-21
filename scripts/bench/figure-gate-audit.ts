/**
 * بوابة الشكل على البنك كله: كام صف بيشاور على شكل ومش معاه شكل.
 *
 * السبب: البوابة كانت عربي بس، وصفوف اللغات في البنك أسئلتها بالفرنساوي
 * والإنجليزي. صف فيزياء حقيقي (p21/q36) عدّى وهو بيقول «comme dans la figure»
 * ومعهوش شكل، واتعلّم متحقق. الرقم المطلوب هو عدد الصفوف اللي في نفس الحالة،
 * مش الطمأنينة إنها كانت حالة واحدة.
 *
 * التشغيل: npx tsx scripts/bench/figure-gate-audit.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gateFigureReference, findFigureReference } from "../../src/lib/exam-figure-gate";

const PAT = readFileSync(
  process.env.SUPABASE_PAT_FILE ??
    "/home/sandbox/.vault/supabase-pat-for-nazemly-os-3b1e77/password",
  "utf8"
).trim();
const API = "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query";

async function sql(query: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as Record<string, unknown>[];
}

interface Row {
  id: string;
  subject: string | null;
  question: string | null;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  figures: unknown;
  check_status: string | null;
  answer_status: string | null;
  source_url: string | null;
}

function hasAnyFigure(row: Row): boolean {
  if (row.has_figure === true) return true;
  const f = row.figures;
  if (Array.isArray(f) && f.length > 0) return true;
  if (typeof f === "string" && f.trim() !== "" && f.trim() !== "[]") return true;
  return false;
}

const LATIN = /[A-Za-z]{4,}/;

async function main() {
  const rows = (await sql(
    `select id, subject, question, has_figure, needs_figure, figures, check_status, answer_status, source_url
     from question_bank`
  )) as unknown as Row[];

  let refs = 0;
  let held = 0;
  let noFigure = 0;
  let latin = 0;
  let noFigureLatin = 0;
  let noFigureFlagged = 0;
  const printable = new Map<string, number>();
  const bySubject = new Map<string, { refs: number; noFigure: number }>();
  const samples: { id: string; subject: string; text: string }[] = [];
  const figureless: Record<string, unknown>[] = [];

  for (const row of rows) {
    const text = row.question ?? "";
    const g = gateFigureReference(text);
    if (!g.hasReference) continue;
    refs++;
    const isLatin = LATIN.test(text);
    if (isLatin) latin++;
    if (!g.safe) held++;
    if (!hasAnyFigure(row)) {
      noFigure++;
      if (isLatin) noFigureLatin++;
      if (row.needs_figure === true) noFigureFlagged++;
      const status = `${row.answer_status ?? '-'}/${row.check_status ?? '-'}`;
      printable.set(status, (printable.get(status) ?? 0) + 1);
      const key = row.subject ?? "(null)";
      const entry = bySubject.get(key) ?? { refs: 0, noFigure: 0 };
      entry.refs++;
      entry.noFigure++;
      bySubject.set(key, entry);
      if (samples.length < 6) samples.push({ id: row.id, subject: key, text: text.slice(0, 90) });
      figureless.push({
        id: row.id,
        subject: row.subject,
        reference: findFigureReference(text),
        figure_attached: false,
        has_figure: row.has_figure,
        needs_figure: row.needs_figure,
        figures: row.figures,
        answer_status: row.answer_status,
        check_status: row.check_status,
        source_url: row.source_url,
      });
    }
  }

  console.log(`rows in bank: ${rows.length}`);
  console.log(`reference a figure at all: ${refs} (${latin} of them written in Latin script)`);
  console.log(`reference a figure and carry none: ${noFigure} (${noFigureLatin} Latin script, ${noFigure - noFigureLatin} Arabic)`);
  console.log(`would be held by the gate (reference is load-bearing): ${held}`);
  console.log(`of those without a figure, already flagged needs_figure: ${noFigureFlagged} (still printable: ${noFigure - noFigureFlagged})`);
  console.log("\nby subject (rows that reference a figure and carry none):");
  for (const [subject, v] of [...bySubject.entries()].sort((a, b) => b[1].noFigure - a[1].noFigure)) {
    console.log(`  ${subject}: ${v.noFigure}`);
  }
  console.log("\nthose rows by answer_status/check_status:");
  for (const [k, v] of [...printable.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  const out = process.env.FIGURELESS_OUT ?? "/downloads/qa-figureless.jsonl";
  writeFileSync(out, figureless.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`\nwrote ${figureless.length} rows to ${out}`);
  console.log("\nsamples:");
  for (const s of samples) console.log(`  ${s.subject} | ${s.text}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
