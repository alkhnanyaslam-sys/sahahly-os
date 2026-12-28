#!/usr/bin/env node
/**
 * فحص وضع قراءة الدرس/الملخص: تفضيل محلي مستقل عن إعدادات الإتاحة
 * العامة، وافتراضيه (١/١) يطابق مقاسات الديمو حرفيًا، وشريطه لا يطبع.
 * تشغيل: npm run check:reading
 */
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const mode = read("src/components/ReadingMode.tsx");
const css = read("src/app/globals.css");
const summary = read("src/components/SummaryArticle.tsx");
const material = read("src/app/student/material/[id]/page.tsx");

let failures = 0;
function check(label, ok) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

check(
  "مفتاح تخزين مستقل عن الإتاحة العامة",
  mode.includes('READING_STORAGE_KEY = "nazemly-reading"') &&
    !/localStorage\.\w+\([^)]*nazemly-a11y/.test(mode)
);
check("الافتراضي خط ١ وتباعد ١ (شكل الديمو)", mode.includes("const DEFAULTS: ReadingPrefs = { fontScale: 1, lineHeight: 1 }"));
check("إعادة الضبط تمسح التفضيل المحفوظ", mode.includes("removeItem(READING_STORAGE_KEY)"));
check("قيم محفوظة غريبة تتقرب لأقرب خطوة معروفة", mode.includes("function nearest("));
check("الشريط لا يظهر في الطباعة", mode.includes('className="no-print'));
check("أزرار لمس ٤٤px على الأقل وشريط يلتف على الهاتف", mode.includes("min-h-11") && mode.includes("flex-wrap"));
check("حالات مضغوطة معلنة لقارئ الشاشة", mode.includes("aria-pressed") && mode.includes("aria-live"));
check("ألوان من توكنات الثيم (فاتح/داكن)", mode.includes("bg-surface") && mode.includes("dark:bg-navy-800"));

for (const [cls, size, leading] of [
  ["nz-reading-body", "0.875rem", "2rem"],
  ["nz-reading-body-tight", "0.875rem", "1.75rem"],
  ["nz-reading-small", "0.75rem", "1.5rem"],
]) {
  check(
    `${cls} = ${size}/${leading} عند الافتراضي`,
    css.includes(`.${cls} {`) &&
      css.includes(`font-size: calc(${size} * var(--reading-scale, 1))`) &&
      css.includes(`line-height: calc(${leading} * var(--reading-leading, 1))`)
  );
}
check("عنوان الملخص 1.5rem عند الافتراضي", css.includes("font-size: calc(1.5rem * var(--reading-scale, 1))"));

check("SummaryArticle ملفوف بوضع القراءة (طالب ومدرس)", summary.includes("<ReadingShell>") && summary.includes("nz-reading-body"));
check("صفحة مادة الدرس ملفوفة بوضع القراءة", material.includes("<ReadingShell>") && material.includes("nz-reading-body"));
check("لا نص قراءة بمقاس ثابت متبقٍ في الملخص", !/text-sm leading-[78]/.test(summary) && !/text-sm leading-[78]/.test(material));

if (failures) {
  console.error(`\n${failures} فحص فشل`);
  process.exit(1);
}
console.log("\nوضع القراءة: كل الفحوص ناجحة");
