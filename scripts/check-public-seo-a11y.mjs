#!/usr/bin/env node
/**
 * حارس تدقيق فريق 5: SEO الصفحات العامة الفرعية، skip-link،
 * اختصارات الكيبورد بلا خطف كتابة، سلامة اشتراك إشعارات الويب،
 * وخصوصية تحليلات الاستخدام. فحص ثابت سريع بلا شبكة ولا قاعدة.
 * تشغيل: npm run check:seo-a11y
 */
import { readFileSync, existsSync } from "node:fs";

const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const failures = [];
const check = (ok, label) => {
  if (!ok) failures.push(label);
};

// 3) كل صفحة عامة فرعية لها metadata خاصة (عنوان/وصف/canonical/OG)
//    عبر publicMetadata — في الصفحة نفسها أو layout لمكوّن العميل.
const seoFiles = [
  "src/app/pricing/page.tsx",
  "src/app/faq/page.tsx",
  "src/app/privacy/page.tsx",
  "src/app/terms/page.tsx",
  "src/app/library/page.tsx",
  "src/app/login/page.tsx",
  "src/app/signup/layout.tsx",
  "src/app/student/signup/layout.tsx",
  "src/app/student/login/layout.tsx",
  "src/app/forgot-password/layout.tsx",
  "src/app/reset-password/layout.tsx",
  "src/app/r/[code]/layout.tsx",
  "src/app/contest/layout.tsx",
  "src/app/contest/rules/page.tsx",
  "src/app/contest/leaderboard/page.tsx",
  "src/app/contest/privacy/page.tsx",
  "src/app/contest/login/page.tsx",
  "src/app/contest/register/page.tsx",
  "src/app/contest/upload/page.tsx",
  "src/app/contest/my-submissions/page.tsx",
];
for (const file of seoFiles) {
  check(read(file).includes("publicMetadata("), `SEO metadata ناقصة: ${file}`);
}
const seo = read("src/lib/seo.ts");
check(seo.includes("canonical") && seo.includes("openGraph") && seo.includes("twitter"),
  "publicMetadata لازم canonical + OG + Twitter");
check(read("next.config.mjs").includes("/brand/og-nazemly-logo-navy-20261231.jpg"), "رابط صورة معاينة واتساب بامتداد ناقص");
check(read("src/app/api/og-image/route.ts").includes("Content-Length"), "صورة المعاينة لازم تعلن حجمها لواتساب");
check(seo.includes("/brand/og-nazemly-logo-navy-20261231.jpg") && !seo.includes("/api/og-image"), "OG لازم صورة ثابتة بامتداد لواتساب");
check(read("src/app/layout.tsx").includes("/brand/og-nazemly-logo-navy-20261231.jpg"), "OG الرئيسية لازم نفس صورة اللوجو الثابتة");
const sitemap = read("src/app/sitemap.ts");
for (const path of ["/pricing", "/faq", "/signup", "/student/signup"]) {
  check(sitemap.includes(`"${path}"`), `sitemap ناقصه ${path}`);
}
// بأمر إسلام 2026-12-30: مكتبة الكتب الرسمية ومسابقة نظملي وزر LinkedIn
// اتشالوا من كل أسطح الاكتشاف (فوتر/بحث دخول/بحث طالب/sitemap/سوشيال)،
// والصفحات والبيانات والروابط القانونية زي ما هي.
check(!sitemap.includes('"/contest'), "sitemap لسه فيه مسابقة نظملي");
for (const file of [
  "src/components/Footer.tsx",
  "src/components/AuthShell.tsx",
  "src/components/student/StudentQuickSearch.tsx",
  "src/config/site.ts",
]) {
  const body = read(file);
  check(!body.includes("linkedin.com"), `${file} لسه فيه LinkedIn`);
  check(!body.includes('"/library"'), `${file} لسه فيه مكتبة الكتب الرسمية`);
  check(!body.includes('"/contest"'), `${file} لسه فيه مسابقة نظملي`);
}

// 4) skip-link أول تركيز + هدفه موجود على كل المسارات + تركيز ظاهر.
check(read("src/app/layout.tsx").includes('href="#main-content"'), "skip-link ناقص في layout");
check(read("src/components/ChromeGate.tsx").includes('id="main-content"'), "هدف skip-link ناقص");
const css = read("src/app/globals.css");
check(css.includes(".nz-skip-link:focus-visible"), "skip-link بلا ظهور عند التركيز");
check(css.includes(":focus-visible"), "حلقة تركيز عامة ناقصة");
check(!css.includes("rgb(var(--ink-muted) / 0.85)"), "تباين placeholder مخفف تحت الحد");

// 8) اختصارات موثقة شغالة: مستمع لكل Alt، Esc، وحارس كتابة لكل Ctrl+K.
const landing = read("src/components/entry/DemoLanding.tsx");
check((landing.match(/listenShortcut/g) ?? []).length >= 2, "Alt+A/Alt+S بلا مستمع على اللاندنج");
check(read("src/components/Footer.tsx").includes("listenShortcut"), "Alt+I بلا مستمع");
const entry = read("src/components/entry/EntryShortcuts.tsx");
check(entry.includes('"Escape"'), "Esc ما بيقفلش بحث اللاندنج");
check(entry.includes("isTypingTarget"), "اختصارات اللاندنج بلا حارس كتابة");
for (const file of [
  "src/components/student/StudentQuickSearch.tsx",
  "src/components/dashboard/TeacherSearch.tsx",
  "src/components/AuthShell.tsx",
  "src/app/owner/owner-shell.tsx",
]) {
  check(read(file).includes("isTypingTarget"), `Ctrl+K بلا حارس كتابة: ${file}`);
}

// 6) إشعارات بموافقة: إذن عند الضغط فقط، endpoint بره الرابط،
//    تراجع عند فشل الحفظ، ومنع خطف اشتراك جهاز غيره.
const push = read("src/components/PushOptIn.tsx");
check(push.includes("Notification.requestPermission()"), "طلب إذن الإشعارات ناقص");
check(!push.includes("?endpoint="), "endpoint في رابط GET بيتلوّج");
check(push.includes("x-push-endpoint"), "endpoint لازم في هيدر");
check(push.includes("createdHere"), "تراجع اشتراك المتصفح عند فشل الحفظ ناقص");
const subscribe = read("src/app/api/push/subscribe/route.ts");
check(subscribe.includes("existingRow"), "حارس خطف اشتراك الإشعارات ناقص");
check(read("docs/web-push-privacy-analytics-ar.md").includes("خطوة إسلام"),
  "توثيق خطوة VAPID لإسلام ناقص");

// 9) تحليلات مجمعة فقط: حدث مغلق مرتبط بالدور، ولا بيانات شخصية
//    في الحدث أو التخزين أو العرض.
const analytics = read("src/lib/usage-analytics.ts");
check(analytics.includes("usageEventMatchesRole"), "ربط حدث التحليلات بالدور ناقص");
for (const personal of ["user_id", "email", "phone", "full_name", "user_agent", "ip_address"]) {
  check(!analytics.includes(personal), `بيان شخصي في التحليلات: ${personal}`);
  check(!read("src/components/UsageBeacon.tsx").includes(personal),
    `بيان شخصي في beacon: ${personal}`);
}
check(!read("src/app/owner/analytics/page.tsx").includes("?? event"),
  "لوحة المالك بتعرض حدث خام غير معروف");

if (failures.length > 0) {
  console.error("فشل حارس SEO/إتاحة/إشعارات/تحليلات:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("حارس SEO/إتاحة/اختصارات/إشعارات/تحليلات: ناجح");
