#!/usr/bin/env node
/**
 * حارس الشكل القديم: يمنع رجوع Lucide/ألوان الهوية القديمة/نسخ الشعار
 * في نطاق الطالب والخارجي والمشترك. المدرس والمالك بره النطاق دلوقتي
 * وبيتعدّوا في التقرير بس، لحد ما فرقهم تنظّفهم فيبقى الحارس شامل.
 * تشغيل: npm run check:design
 */
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCOPE_DIRS = [
  "src/app/student",
  "src/components/student",
  "src/components/students",
  "src/components/entry",
  "src/components/join",
  "src/app/faq",
  "src/app/privacy",
  "src/app/terms",
  "src/app/login",
  "src/app/signup",
  "src/app/forgot-password",
  "src/app/reset-password",
  "src/app/maintenance",
  "src/app/library",
  "src/app/contest",
  "src/app/submit",
  "src/app/subscription",
  "src/app/suspended",
  "src/app/trial-ended",
  "src/app/join",
  "src/app/pricing",
  "src/app/r",
  "src/app/auth",
  "src/app/figure-viewer",
];
const SCOPE_FILES = [
  "src/app/not-found.tsx",
  "src/app/page.tsx",
  "src/app/layout.tsx",
  "src/app/teacher/auth/callback/page.tsx",
  "src/components/DemoIcon.tsx",
  "src/components/BrandMark.tsx",
  "src/components/BrandLockup.tsx",
  "src/components/AuthShell.tsx",
  "src/components/AccessibilitySettings.tsx",
  "src/components/AccountPasswordForm.tsx",
  "src/components/ChromeGate.tsx",
  "src/components/GoogleAuthButton.tsx",
  "src/components/InstallApp.tsx",
  "src/components/PrintButton.tsx",
  "src/components/ReadingMode.tsx",
  "src/components/SummaryArticle.tsx",
  "src/components/ThemeToggle.tsx",
  "src/components/VerifyEmailStep.tsx",
  "src/components/Footer.tsx",
  "src/components/SplashIntro.tsx",
  "src/components/billing/BillingClient.tsx",
  "src/config/palette.ts",
  "src/app/globals.css",
  "src/app/student/student-exact.css",
  "tailwind.config.ts",
];
// ألوان الهوية القديمة قبل الديمو المعتمد. جدول ألوان المواد
// (src/config/subject-style.ts) بره القايمة: قيمه SUBJECT_DEFS الديمو حرفيًا.
const OLD_HEX = ["#2563eb", "#0aa88f", "#7c6ce8", "#f59e0b"];
const LOGO_PATH = "M20 46V19l24 27V19";

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

const files = [
  ...SCOPE_DIRS.flatMap((d) => walk(join(ROOT, d))),
  ...SCOPE_FILES.map((f) => join(ROOT, f)).filter(existsSync),
];
const problems = [];
for (const file of files) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  if (/from\s+["']lucide-react["']/.test(text)) problems.push(`${rel}: استيراد lucide-react`);
  for (const hex of OLD_HEX) {
    // محددات [style*=...] بتطابق ألوان مواد الديمو inline عشان الليلي، مش هوية قديمة.
    const bare = text
      .split("\n")
      .filter((line) => !line.includes("[style*="))
      .join("\n")
      .toLowerCase();
    if (bare.includes(hex)) problems.push(`${rel}: لون هوية قديم ${hex}`);
  }
  if (rel !== "src/components/DemoIcon.tsx" && text.includes(LOGO_PATH)) {
    problems.push(`${rel}: نسخة مرسومة من الشعار بره المصدر الوحيد`);
  }
}
if (existsSync(join(ROOT, "public/references"))) {
  problems.push("public/references: مجلد مخدوم علنًا رجع");
}

// Lucide اتشال من المشروع كله (حزمة وكود) — أي رجوع في أي ملف أو في
// package.json يبقى مشكلة، مش تقرير بس.
const outside = walk(join(ROOT, "src")).filter(
  (f) => !files.includes(f) && /from\s+["']lucide-react["']/.test(readFileSync(f, "utf8"))
);
for (const f of outside) problems.push(`${relative(ROOT, f)}: استيراد lucide-react`);
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
if (pkg.dependencies?.["lucide-react"] || pkg.devDependencies?.["lucide-react"]) {
  problems.push("package.json: حزمة lucide-react رجعت");
}

if (problems.length) {
  console.error("✗ الشكل القديم رجع في نطاق الطالب/الخارجي:");
  for (const p of problems) console.error("  -", p);
  process.exit(1);
}
console.log(
  `✓ نطاق الطالب/الخارجي نضيف (${files.length} ملف): لا Lucide ولا ألوان قديمة ولا نسخ شعار.`
);
console.log(`  وبره النطاق كمان صفر Lucide في المشروع كله، والحزمة مش في package.json.`);
