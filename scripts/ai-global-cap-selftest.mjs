#!/usr/bin/env node
/**
 * اختبار ذاتي لسقف إنفاق الذكاء الاصطناعي العالمي اليومي
 * (src/lib/ai-global-cap-policy.ts) من غير شبكة ولا قاعدة ولا حزم:
 * العدّاد بيتحقن كبديل. وبيحرس تغطية المسارات: أي ملف في src بينادي
 * موديل مباشرة (models.generateContent) أو failoverAcrossProviders لازم
 * يكون فيه assertAiGlobalDailyCap، وإلا إنفاقه برّه السقف.
 *
 * التشغيل: node scripts/ai-global-cap-selftest.mjs
 */
import { register } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\\.(ts|mjs|js|json)$/.test(specifier)) {
    const url = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
}`)
);

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const cap = await imp("src/lib/ai-global-cap-policy.ts");
const ratePolicy = await imp("src/lib/rate-limit-policy.ts");

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ---------------- تحليل AI_GLOBAL_DAILY_CAP ---------------- */
check("غير مضبوط/فارغ = الافتراضي 20000", cap.parseAiGlobalDailyCap(undefined) === 20000 && cap.parseAiGlobalDailyCap("") === 20000 && cap.parseAiGlobalDailyCap("  ") === 20000);
check("قيمة غير صالحة/سالبة = الافتراضي", cap.parseAiGlobalDailyCap("abc") === 20000 && cap.parseAiGlobalDailyCap("-5") === 20000 && cap.parseAiGlobalDailyCap("Infinity") === 20000);
check("صفر = تعطيل صريح", cap.parseAiGlobalDailyCap("0") === 0);
check("قيمة صحيحة بتتاخد، والكسر بيتنقص", cap.parseAiGlobalDailyCap(" 500 ") === 500 && cap.parseAiGlobalDailyCap("12.9") === 12);

/* ---------------- العدّ والرفض ---------------- */
{
  const calls = [];
  await cap.assertAiGlobalDailyCapWith("contest_vision_transcribe", async (...args) => {
    calls.push(args);
    return true;
  }, 20000);
  check(
    "المسموح بيعدّ مرة واحدة على نفس العدّاد/النافذة",
    calls.length === 1 && calls[0][0] === "ai-global-day" && calls[0][1] === "global" && calls[0][2] === 86400 && calls[0][3] === 20000,
    JSON.stringify(calls)
  );
}
{
  let error = null;
  try {
    await cap.assertAiGlobalDailyCapWith("exam_verifier_batch", async () => false, 20000);
  } catch (e) {
    error = e;
  }
  check(
    "بلوغ السقف بيرمي AiGlobalDailyCapError بالرسالة العربية",
    cap.isAiGlobalDailyCapError(error) && error.cap === 20000 && error.feature === "exam_verifier_batch" && /حد الاستخدام اليومي/.test(error.message)
  );
  check("خطأ عادي مش خطأ سقف", !cap.isAiGlobalDailyCapError(new Error("429 quota")));
}
{
  let called = false;
  await cap.assertAiGlobalDailyCapWith("ingestion_extract", async () => {
    called = true;
    return false;
  }, 0);
  check("السقف صفر ما بيناديش العدّاد أصلًا", !called);
}
{
  const seen = [];
  process.env.AI_GLOBAL_DAILY_CAP = "7";
  await cap.assertAiGlobalDailyCapWith("quiz_verify", async (bucket, key, windowSeconds, max) => {
    seen.push(max);
    return true;
  });
  process.env.AI_GLOBAL_DAILY_CAP = "مش-رقم";
  await cap.assertAiGlobalDailyCapWith("quiz_verify", async (bucket, key, windowSeconds, max) => {
    seen.push(max);
    return true;
  });
  delete process.env.AI_GLOBAL_DAILY_CAP;
  check("القيمة من البيئة، وغير الصالحة ترجع للافتراضي", seen[0] === 7 && seen[1] === 20000, JSON.stringify(seen));
}
check(
  "bucket السقف مسجل fail-open (عطل العدّاد ما يقفلش المنصة)",
  ratePolicy.rateLimitFailureAllows(cap.AI_GLOBAL_CAP_BUCKET) === true
);

/* ---------------- حارس تغطية المسارات ---------------- */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}
const uncovered = [];
for (const file of walk(join(root, "src"))) {
  const rel = file.slice(root.length + 1);
  // تعريف الـfailover نفسه، وملفا السقف (توثيقهما بيذكر النداءات بالاسم)
  if (["src/lib/ai-router.ts", "src/lib/ai-global-cap.ts", "src/lib/ai-global-cap-policy.ts"].includes(rel)) continue;
  const text = readFileSync(file, "utf8");
  const callsModel = text.includes("models.generateContent") || text.includes("failoverAcrossProviders({");
  if (callsModel && !text.includes("assertAiGlobalDailyCap(")) uncovered.push(rel);
}
check("كل مسار إنتاجي بينادي موديل بيعدّ على السقف", uncovered.length === 0, uncovered.join(", "));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
