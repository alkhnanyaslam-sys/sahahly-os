#!/usr/bin/env node
/**
 * تحميل صور الأسئلة من ملف خريطة (figure map).
 *
 * القاعدة: اللودر بيقرا خريطة، مش glob ومش اسم بيركّبه بنفسه.
 * الـ figure_file اللي جوه الصف اقتراح بس: الملف الحقيقي بيوصل بلاحقة hash
 * (q3-d3c5867b.png) والل Ingres مبيعرفهاش وقت كتابة الصف، فمفيش طريقة
 * نستنتجها. اللي بيفصل هو ملف الخريطة اللي بيتسلّم جنب الـ JSONL:
 *   { "<bank_row_id>": "<اسم الملف كما هو على القرص>" }
 * مفتاح مش موجود = مفيش شكل للصف ده. مش خطأ، ومش تخمين.
 *
 * الاستخدام:
 *   node scripts/load-figure-map.mjs --jsonl rows.jsonl --map map.json --batch bio2027-L01 [--dry-run] [--load]
 *
 * بدون --load مفيش أي كتابة في قاعدة البيانات.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);

const jsonlPath = flag("--jsonl");
const mapPath = flag("--map");
const batch = flag("--batch");
const dryRun = !has("--load");

if (!jsonlPath || !mapPath || !batch) {
  console.error("usage: --jsonl FILE --map FILE --batch NAME [--load]");
  process.exit(2);
}

const rows = fs
  .readFileSync(jsonlPath, "utf8")
  .split("\n")
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line));

const map = JSON.parse(fs.readFileSync(mapPath, "utf8"));
const mapDir = path.dirname(path.resolve(mapPath));

function decide(row) {
  const crop = row.figure_crop ?? {};
  const status = crop.status ?? null;
  const border = crop.border_clean ?? null;
  const mapped = map[row.bank_row_id];

  // 1) الشكل نفسه مش قابل للتسليم: مفيش إرفاق، والصف بيتحجز مع السبب.
  if (status === "unshippable") {
    return {
      attach: null,
      needs_figure: true,
      quarantined: true,
      note: `الشكل مش قابل للتسليم: ${crop.reason ?? "مفيش سبب مسجّل"}`,
      printable: false,
    };
  }

  // 2) مفيش مفتاح في الخريطة: مفيش صورة للصف، وبيتحجز زي أي صف مستني شكل.
  if (!mapped) {
    return {
      attach: null,
      needs_figure: true,
      quarantined: false,
      note: "مستني شكل: مفيش صورة في خريطة الصور",
      printable: false,
    };
  }

  const file = path.resolve(mapDir, mapped);
  if (!fs.existsSync(file)) {
    return {
      attach: null,
      needs_figure: true,
      quarantined: false,
      note: `الخريطة بتقول ${mapped} والملف مش موجود`,
      printable: false,
    };
  }

  // 3) الشكل اتسلّم بس تمرير الحدود لسه ماتعملش: بيترفق وبيتحجز.
  if (border === "not-recorded" || border === null) {
    return {
      attach: mapped,
      needs_figure: true,
      quarantined: false,
      note: "الشكل مرفوع وباقي تمرير الحدود",
      printable: false,
    };
  }

  // 4) جاهز.
  return { attach: mapped, needs_figure: false, quarantined: false, note: null, printable: true };
}

const results = rows.map((row) => ({ row, verdict: decide(row) }));

console.log(`rows: ${results.length}  map keys: ${Object.keys(map).length}  batch: ${batch}`);
for (const { row, verdict } of results) {
  console.log(
    [
      row.bank_row_id,
      verdict.attach ? `attach ${batch}/${path.basename(verdict.attach)}` : "attach -",
      `needs_figure=${verdict.needs_figure}`,
      `quarantined=${verdict.quarantined}`,
      `printable=${verdict.printable}`,
      verdict.note ? `note: ${verdict.note.slice(0, 70)}` : "",
    ].join(" | ")
  );
}

const printable = results.filter((r) => r.verdict.printable).length;
console.log(`printable after load: ${printable} of ${results.length}`);

if (dryRun) {
  console.log("DRY RUN: nothing written.");
  process.exit(0);
}
console.log("--load given; upload and DB write are the next step (not implemented in this dry-run version).");
