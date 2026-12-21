/** Measures readMaterialPdf alone - that is what student/material/upload spends its 60s on. */
import fs from "node:fs";
import path from "node:path";
import { readMaterialPdf } from "@/lib/gemini";

const DIR = "/downloads/testcorpus/inputs";
const FILES = [
  "01_book_p24_photo.jpg",
  "02_book_p59_exercise_photo.jpg",
  "03_book_p26_hard_photo.jpg",
  "04_book_p24_handwriting_photo.jpg",
  "05_paper_amiri_font_photo.jpg",
];
const only = (process.argv[2] ?? "").split(",").filter(Boolean);

async function main() {
  for (const file of FILES) {
    if (only.length && !only.some((o) => file.startsWith(o))) continue;
    const buf = fs.readFileSync(path.join(DIR, file));
    const t0 = Date.now();
    try {
      const r = await readMaterialPdf({ mimeType: "image/jpeg", base64: buf.toString("base64") });
      console.log(`${file}: ${Date.now() - t0}ms readable=${r.readable} chars=${r.text.length}`);
    } catch (e) {
      console.log(`${file}: ${Date.now() - t0}ms ERROR ${e instanceof Error ? e.message.slice(0, 120) : e}`);
    }
  }
}
main().then(() => process.exit(0));
