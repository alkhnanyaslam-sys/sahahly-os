// حارس رقم الدعم: الرقم القديم ممنوع بأي صيغة، والحالي لازم يظهر في الفوتر.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const OLD = [/01016295024/, /201016295024/, /101\s*629\s*5024/];
let bad = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|css|json|md)$/.test(name)) {
      const text = readFileSync(path, "utf8");
      // هذا الحارس نفسه يذكر الصيغ القديمة كأنماط فقط
      if (path.endsWith("check-support-number.mjs")) continue;
      if (OLD.some((re) => re.test(text))) bad.push(path);
      // قصّ الرقم الدولي للعرض بيوقع الصفر الأول (1064138526) — العرض
      // من SUPPORT_PHONE_DISPLAY في wa-link.ts بس، لا slice برّه.
      if (!path.endsWith("src/lib/wa-link.ts") && /WHATSAPP_NUMBER\s*\.\s*slice/.test(text)) {
        bad.push(`${path}: support number truncated via WHATSAPP_NUMBER.slice — use SUPPORT_PHONE_DISPLAY`);
      }
    }
  }
}
walk("src"); walk("public");
const footer = readFileSync("src/components/Footer.tsx", "utf8");
if (!footer.includes("SUPPORT_PHONE_DISPLAY")) bad.push("Footer must read support number from wa-link single source");
if (bad.length) { console.error("support-number guard failed:", bad); process.exit(1); }
console.log("support-number guard ok");


