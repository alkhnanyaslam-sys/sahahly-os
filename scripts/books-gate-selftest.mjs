#!/usr/bin/env node
/**
 * Regression لفحص Cloudflare (فريق أ): بوابة الكتب وتسميم البنك.
 * تشغيل: node scripts/books-gate-selftest.mjs — بلا شبكة ولا قاعدة.
 */
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier === "next/cache" || specifier.endsWith("supabase/server")) {
    return { url: "data:text/javascript,export const unstable_cache=(fn)=>fn;export const createAdminClient=()=>{throw new Error('no db in selftest')}", shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const url = pathToFileURL(root + "/src/" + specifier.slice(2) + ".ts");
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\\.(ts|mjs|js|json)$/.test(specifier)) {
    const url = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
}`)
);
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const rights = await imp("src/lib/ingestion/rights.ts");
const paper = await imp("src/lib/question-bank-paper.ts");
const ext = await imp("src/lib/external-books.ts");
const sourceBooks = await imp("src/lib/source-books.ts");

let failed = 0;
const check = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) failed += 1;
};

// 1) بوابة الطالب: تجاري/بلا مصدر بره، وزاري/داخلي موثّق جوه، مقفول بره الكل
const gate = sourceBooks.buildStudentSourceGate([
  { name: "وزارة التربية والتعليم 2025", kind: "ministry", serving: true, license_status: "ministry_official" },
  { name: "داخلي", kind: "internal", serving: true, license_status: "internal" },
  { name: "المعاصر", kind: "commercial", serving: true, license_status: "unknown" },
  { name: "كتاب مقفول", kind: "internal", serving: false, license_status: "internal" },
]);
check("gate: commercial blocked for regular student",
  !sourceBooks.sourceAllowedForStudent("المعاصر", gate, false));
check("gate: null source blocked for regular student",
  !sourceBooks.sourceAllowedForStudent(null, gate, false));
check("gate: ministry allowed", sourceBooks.sourceAllowedForStudent("وزارة التربية والتعليم 2025", gate, false));
check("gate: internal allowed", sourceBooks.sourceAllowedForStudent("داخلي", gate, false));
check("gate: hidden blocked even with books gate open",
  !sourceBooks.sourceAllowedForStudent("كتاب مقفول", gate, true));
check("gate: SQL filter names only allowed + ministry prefix",
  !sourceBooks.regularStudentSourceFilter(gate).includes("المعاصر"));

// 2) حقوق المصدر: التجاري أولًا، والاسم وحده لا يمنح رسمي/داخلي
check("rights: commercial in official folder stays commercial",
  rights.classifySource({ name: "المعاصر فيزياء.pdf", parentNames: ["official ministry"] }).rightsStatus === "commercial_unverified");
check("rights: official by filename alone is not servable",
  rights.classifySource({ name: "official ministry exam.pdf" }).servable === false);
check("rights: nazemly by filename alone is not servable",
  rights.classifySource({ name: "نظملي أسئلة.pdf" }).servable === false);
check("rights: documented hint still grants",
  rights.classifySource({ name: "x.pdf", hint: "official" }).servable === true);
process.env.INGESTION_LICENSED_SOURCES = "licensed-book";
check("rights: licensed substring does not grant",
  rights.classifySource({ name: "licensed-book-extra.pdf" }).servable === false);
check("rights: licensed exact name grants",
  rights.classifySource({ name: "licensed-book.pdf" }).rightsStatus === "licensed");
delete process.env.INGESTION_LICENSED_SOURCES;

// 3) سؤال مدرس محجوز: لصاحبه بس في الورقة
const own = { answer_status: "held", source: "teacher_entry", updated_by: "teacher:t1" };
check("teacher: own held recognised", paper.isOwnHeldTeacherQuestion(own, "t1"));
check("teacher: other teacher's held not recognised", !paper.isOwnHeldTeacherQuestion(own, "t2"));
check("teacher: anonymous not recognised", !paper.isOwnHeldTeacherQuestion(own, null));

// 5) overlap مرجع الأسلوب
const passage = "واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة أحد عشر اثنا عشر ثلاثة عشر";
check("style: verbatim 12-word window detected",
  ext.containsStyleGuideOverlap(`مقدمة ${passage} خاتمة`, [passage]));
check("style: short shared phrase allowed",
  !ext.containsStyleGuideOverlap("واحد اثنان ثلاثة فقط", [passage]));

console.log(failed === 0 ? "ALL PASS" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
