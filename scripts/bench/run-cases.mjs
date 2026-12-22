/**
 * مشغّل حالات البوابات: `npm run test:bench` (تدقيق 22 ديسمبر 2026).
 *
 * بيجمع كل ملفات `scripts/bench/*-cases.ts` الموجودة فعلًا وقت التشغيل
 * (مش قايمة مكتوبة بالإيد تتقادم) وبيشغّل كل واحد في عملية مستقلة بـ`tsx`
 * الموجود أصلًا في devDependencies — مفيش حزم جديدة. ملف جديد بنفس النمط
 * بيدخل تلقائيًا.
 *
 * الحكم على النجاح: كود خروج صفر **و** مفيش سطر بيبدأ بـFAIL في المخرجات
 * (فيه ملفات كانت بتطبع FAIL وتخرج بصفر — اتصلح اللي لقيناه، والحزام ده
 * بيحمي من اللي جاي). أي فشل بيخلي المشغّل نفسه يخرج بـ1 عشان ينفع في CI.
 *
 * `no-verdict-cases.ts` بيستبدل fetch بنسخة وهمية، بس مكتبة Gemini بتشترط
 * وجود GEMINI_API_KEY قبل ما تبني العميل؛ فبنحط قيمة وهمية لو المتغير مش
 * مضبوط — مفيش أي طلب شبكة حقيقي بيطلع من الحالات دي.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const benchDir = dirname(fileURLToPath(import.meta.url));
const rootDir = join(benchDir, "..", "..");
const cases = readdirSync(benchDir)
  .filter((name) => name.endsWith("-cases.ts"))
  .sort();

if (cases.length === 0) {
  console.error("مفيش ملفات *-cases.ts في scripts/bench — ده نفسه فشل.");
  process.exit(1);
}

// tsx من node_modules المحلية الأول؛ غيابها معناه إن الحزم مش متثبتة،
// وده بيتقال صراحة بدل محاولة تنزيل أي حاجة من الشبكة.
const localTsx = join(rootDir, "node_modules", ".bin", "tsx");
if (!existsSync(localTsx)) {
  console.error(
    "tsx مش موجودة في node_modules — ثبّت حزم المشروع الأول (npm install أو pnpm install) وبعدين شغّل npm run test:bench."
  );
  process.exit(2);
}

const env = { ...process.env };
if (!env.GEMINI_API_KEY) env.GEMINI_API_KEY = "bench-dummy-key-no-network";

let failed = 0;
for (const name of cases) {
  const result = spawnSync(localTsx, [join(benchDir, name)], {
    cwd: rootDir,
    env,
    encoding: "utf8",
    timeout: 120_000,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const printedFail = /^FAIL\b/m.test(output);
  const ok = result.status === 0 && !printedFail && !result.error;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed += 1;
    if (result.error) console.log(`      ${result.error.message}`);
    for (const line of output.trimEnd().split("\n").slice(-15)) {
      console.log(`      ${line}`);
    }
  }
}

console.log(
  failed === 0
    ? `\nكل حالات البوابات عدّت (${cases.length} ملف).`
    : `\n${failed} من ${cases.length} ملف حالات فشل.`
);
process.exit(failed === 0 ? 0 : 1);
