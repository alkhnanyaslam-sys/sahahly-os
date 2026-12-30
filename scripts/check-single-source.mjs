// حارس المصدر الواحد: أي تغيير سعر/رقم دعم يسمع في كل مكان.
// ممنوع: رقم دعم ثابت بره wa-link.ts، وسعر باقة ثابت في شاشة عرض
// (الأسعار الحية من billing_plans عبر live-pricing.ts، وpricing.ts
// fallback بس)، وعدد أسئلة البنك ثابت في شاشة عرض (العدد الحي
// من question_bank عبر question-count.ts). التشغيل: npm run check:single-source
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SUPPORT_LITERAL = /01064138526|201064138526/;
const PRICE_LITERAL =
  /(?:^|[^\d])(?:99|149|199|449|499|1299|4990|12990)(?:[^\d]|$)[^\n]{0,24}(?:جنيه|ج\.م|شهري|سنوي|للترم)|(?:جنيه|ج\.م)[^\n]{0,24}(?:^|[^\d])(?:99|149|199|449|499|1299)(?:[^\d]|$)|price_amount\s*===\s*(?:99|149|199|449|499|1299)\b/;
const ALLOW = new Set([
  "src/lib/wa-link.ts",
  "src/lib/pricing.ts",
  "src/lib/live-pricing.ts",
  "scripts/check-single-source.mjs",
  "scripts/check-support-number.mjs",
]);
const QUESTION_COUNT_LITERAL = /144000|144,000|120318/;
const bad = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(name) && !/selftest|bench/.test(path)) {
      if (ALLOW.has(path)) continue;
      const text = readFileSync(path, "utf8");
      if (SUPPORT_LITERAL.test(text)) bad.push(`${path}: support number literal`);
      if (PRICE_LITERAL.test(text)) bad.push(`${path}: hardcoded plan price`);
      if (QUESTION_COUNT_LITERAL.test(text)) bad.push(`${path}: hardcoded question count`);
    }
  }
}
walk("src");
if (bad.length) {
  console.error("single-source guard failed:\n" + bad.join("\n"));
  process.exit(1);
}
console.log("single-source guard ok");
