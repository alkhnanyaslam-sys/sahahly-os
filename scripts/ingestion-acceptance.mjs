#!/usr/bin/env node
/**
 * اختبارات قبول محلية لنظام AI Question Ingestion — من غير إنتاج ولا أسرار.
 *
 * بيفحص العقود المحلية فعلًا (وجود الملفات، أمان الـ migration، حماية
 * الـ Cron، جدولة كل ساعة، صفحة الإدارة، env.example، التوثيق)، وبيطبع
 * حالات القبول الـ 15 بصدق: الدليل المحلي المتاح لكل حالة، وما لسه محتاج
 * بيئة حقيقية (Google Drive / Gemini / قاعدة بيانات) عشان يُعتبر ناجحًا.
 * الفحص الثابت للكود مش تشغيل فعلي، والسكربت ما بيدّعيش غير كده.
 *
 * الاستخدام:
 *   node scripts/ingestion-acceptance.mjs            # خروج 1 لو فيه FAIL/BLOCKED في العقود
 *   node scripts/ingestion-acceptance.mjs --strict   # خروج 1 كمان لو فيه حالات محتاجة بيئة حقيقية
 *   node scripts/ingestion-acceptance.mjs --root /path/to/repo
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const rootArgIndex = args.indexOf("--root");
const ROOT =
  rootArgIndex >= 0 && args[rootArgIndex + 1]
    ? args[rootArgIndex + 1]
    : join(dirname(fileURLToPath(import.meta.url)), "..");

const PASS = "PASS-LOCAL"; // اختُبر محليًا فعلًا (فحص ملفات/عقود)
const FAIL = "FAIL"; // موجود لكنه مخالف للعقد
const BLOCKED = "BLOCKED"; // ناقص: ملف/عقد لسه مش موجود
const NEEDS_ENV = "NEEDS-ENV"; // محتاج بيئة حقيقية، لم يُنفّذ هنا
const WARN = "WARN";

const contractResults = [];

function record(status, title, detail) {
  contractResults.push({ status, title, detail });
  console.log(`  [${status}] ${title}${detail ? ` — ${detail}` : ""}`);
}

function read(rel) {
  const path = join(ROOT, rel);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

function walk(relDir, extensions) {
  const base = join(ROOT, relDir);
  if (!existsSync(base)) return [];
  const out = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) visit(path);
      else if (!extensions || extensions.some((ext) => entry.endsWith(ext))) out.push(path);
    }
  };
  visit(base);
  return out;
}

function rel(path) {
  return relative(ROOT, path);
}

function findFiles(relDirs, extensions, pattern) {
  const hits = [];
  for (const dir of relDirs) {
    for (const path of walk(dir, extensions)) {
      const text = readFileSync(path, "utf8");
      if (pattern.test(text)) hits.push({ path, text });
    }
  }
  return hits;
}

/* ================= فحوص العقود المحلية ================= */

console.log(`AI Question Ingestion — اختبارات قبول محلية`);
console.log(`الجذر: ${ROOT}\n`);
console.log("== عقود محلية (فحص فعلي للملفات) ==");

/* --- الـ migration --- */
const migrationHits = findFiles(
  ["db/migrations", "supabase/migrations"],
  [".sql"],
  /ingestion_(settings|files|jobs|logs|question_links)/
);
const migrationText = migrationHits.map((h) => h.text).join("\n");
const requiredTables = [
  "ingestion_settings",
  "ingestion_files",
  "ingestion_jobs",
  "ingestion_logs",
  "ingestion_question_links",
];

if (migrationHits.length === 0) {
  record(BLOCKED, "migration جداول الاستيراد", "لا ملف SQL فيه جداول ingestion_* في db/migrations أو supabase/migrations");
} else {
  record(PASS, "migration جداول الاستيراد موجودة", migrationHits.map((h) => rel(h.path)).join(", "));
  for (const table of requiredTables) {
    const created = new RegExp(`create\\s+table\\s+(if\\s+not\\s+exists\\s+)?(public\\.)?${table}\\b`, "i").test(migrationText);
    record(created ? PASS : BLOCKED, `جدول ${table}`, created ? "CREATE TABLE موجود" : "غير منشأ في الـ migration");
  }

  // أمان: لا DROP/TRUNCATE/DELETE على جداول حالية (غير ingestion_*)
  const sqlNoComments = migrationText.replace(/--[^\n]*/g, "");
  const destructive = [];
  const patterns = [
    [/\bdrop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi, "DROP TABLE"],
    [/\btruncate\s+(?:table\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi, "TRUNCATE"],
    [/\bdelete\s+from\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi, "DELETE FROM"],
  ];
  for (const [regex, label] of patterns) {
    for (const match of sqlNoComments.matchAll(regex)) {
      if (!match[1].startsWith("ingestion_")) destructive.push(`${label} ${match[1]}`);
    }
  }
  record(
    destructive.length === 0 ? PASS : FAIL,
    "الـ migration بلا DROP/TRUNCATE/DELETE على جداول حالية",
    destructive.length === 0 ? "لا عبارات مدمّرة على جداول غير ingestion_*" : destructive.join("; ")
  );

  const alterExisting = [...sqlNoComments.matchAll(/\balter\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi)]
    .map((m) => m[1])
    .filter((t) => !t.startsWith("ingestion_"));
  if (alterExisting.length > 0) {
    record(WARN, "ALTER TABLE على جداول حالية", [...new Set(alterExisting)].join(", ") + " — راجعها يدويًا قبل التطبيق");
  }

  const rlsCount = (sqlNoComments.match(/enable\s+row\s+level\s+security/gi) ?? []).length;
  record(
    rlsCount > 0 ? PASS : WARN,
    "RLS في الـ migration",
    rlsCount > 0 ? `${rlsCount} عبارة enable row level security` : "لا ذكر لـ RLS — تأكد من سياسات الوصول قبل التطبيق"
  );
}

/* --- API المالك --- */
const apiRoute = read("src/app/api/owner/ingestion/route.ts");
const libText = walk("src/lib/ingestion", [".ts"])
  .map((p) => readFileSync(p, "utf8"))
  .join("\n");
if (apiRoute === null) {
  record(BLOCKED, "API ‏/api/owner/ingestion", "src/app/api/owner/ingestion/route.ts غير موجود");
} else {
  record(PASS, "API ‏/api/owner/ingestion موجود", "src/app/api/owner/ingestion/route.ts");
  record(
    /export\s+async\s+function\s+GET/.test(apiRoute) ? PASS : FAIL,
    "GET حالة/إحصاءات/ملفات/logs",
    /export\s+async\s+function\s+GET/.test(apiRoute) ? "معالج GET موجود" : "لا معالج GET"
  );
  record(
    /export\s+async\s+function\s+POST/.test(apiRoute) ? PASS : FAIL,
    "POST أفعال التحكم",
    /export\s+async\s+function\s+POST/.test(apiRoute) ? "معالج POST موجود" : "لا معالج POST"
  );
  for (const action of ["scan_now", "pause", "resume", "retry_failed", "test_connection", "test_file", "enable", "disable"]) {
    const found = apiRoute.includes(action) || libText.includes(action);
    record(found ? PASS : BLOCKED, `فعل ${action}`, found ? "مذكور في الـ API أو مكتبة الاستيراد" : "غير مذكور في العقد المنفّذ");
  }
  const guarded = /requireApiSuperAdmin|getPlatformAdmin|requireSuperAdmin/.test(apiRoute);
  record(guarded ? PASS : FAIL, "حماية API بصلاحية المالك", guarded ? "حارس super-admin مستخدم" : "لا حارس مالك ظاهر في المسار");
}

/* --- Cron --- */
const cronCandidates = walk("src/app/api/cron", [".ts"]);
const cronByPath = cronCandidates.filter((p) => /ingestion/i.test(p));
const cronHits =
  cronByPath.length > 0
    ? cronByPath
    : cronCandidates.filter((p) => /ingestion/i.test(readFileSync(p, "utf8")));
const cronText = cronHits.map((p) => readFileSync(p, "utf8")).join("\n");
if (cronHits.length === 0) {
  record(BLOCKED, "مسار Cron للاستيراد", "لا مسار ingestion تحت src/app/api/cron");
} else {
  record(PASS, "مسار Cron للاستيراد موجود", cronHits.map(rel).join(", "));
  const protectedCron =
    cronText.includes("CRON_SECRET") && /authorization/i.test(cronText) && /Bearer/.test(cronText);
  record(
    protectedCron ? PASS : FAIL,
    "حماية Cron بـ CRON_SECRET",
    protectedCron ? "فحص Authorization: Bearer ${CRON_SECRET} موجود" : "لا فحص Bearer/CRON_SECRET كامل في مسار الـ Cron"
  );
  record(
    /401/.test(cronText) ? PASS : WARN,
    "رفض استدعاء Cron غير مصرّح",
    /401/.test(cronText) ? "رد 401 موجود" : "لا رد 401 ظاهر — راجع رفض غير المصرّح"
  );
}

const vercelRaw = read("vercel.json");
if (vercelRaw === null) {
  record(BLOCKED, "vercel.json", "غير موجود");
} else {
  let crons = [];
  try {
    crons = JSON.parse(vercelRaw).crons ?? [];
  } catch {
    record(FAIL, "vercel.json صالح JSON", "تعذّر تحليله");
  }
  const ingestionCron = crons.find((c) => /ingestion/i.test(c.path ?? ""));
  if (!ingestionCron) {
    record(BLOCKED, "جدولة Cron الاستيراد في vercel.json", "لا إدخال ingestion — الجدولة الساعية لسه مش مسجلة");
  } else {
    // Hobby بيرفض الساعي: اليومي هو المشحون، والساعي مقبول لو الخطة اترقّت Pro.
    const sched = (ingestionCron.schedule ?? "").trim();
    const hourly = /^\d{1,2}\s+\*\s+\*\s+\*\s+\*$/.test(sched);
    const daily = /^\d{1,2}\s+\d{1,2}\s+\*\s+\*\s+\*$/.test(sched);
    record(
      hourly || daily ? PASS : FAIL,
      "جدولة Cron الاستيراد في vercel.json (يومي Hobby أو ساعي Pro)",
      `${ingestionCron.path} @ "${sched}"${daily ? " — يومي (Hobby)" : hourly ? " — ساعي" : " — صيغة غير متوقعة"}`
    );
  }
}

/* --- صفحة الإدارة والتنقّل --- */
const pageText = read("src/app/owner/ingestion/page.tsx");
const clientText = read("src/app/owner/ingestion/ingestion-client.tsx") ?? "";
const pageAll = `${pageText ?? ""}\n${clientText}`;
if (pageText === null) {
  record(BLOCKED, "صفحة /owner/ingestion", "src/app/owner/ingestion/page.tsx غير موجودة");
} else {
  record(PASS, "صفحة /owner/ingestion موجودة", "src/app/owner/ingestion/page.tsx");
  record(pageAll.includes("AI Question Ingestion") ? PASS : FAIL, "عنوان AI Question Ingestion", "");
  record(/requireSuperAdmin/.test(pageText) ? PASS : FAIL, "حراسة الصفحة بصلاحية المالك", /requireSuperAdmin/.test(pageText) ? "requireSuperAdmin في الصفحة" : "لا requireSuperAdmin");
  record(pageAll.includes("/api/owner/ingestion") ? PASS : FAIL, "الصفحة تستهلك API الاستيراد", "");
  for (const label of ["Scan Now", "Pause", "Resume", "Retry Failed", "View Logs", "View Extracted", "Review Pending"]) {
    record(pageAll.includes(label) ? PASS : FAIL, `زر ${label}`, pageAll.includes(label) ? "" : "غير موجود في الصفحة");
  }
  for (const action of ["scan_now", "pause", "resume", "retry_failed", "test_connection", "test_file", "enable", "disable"]) {
    record(pageAll.includes(action) ? PASS : FAIL, `الصفحة ترسل فعل ${action}`, "");
  }
  const blockedMessage = /محجوب/.test(pageAll) && /migration/i.test(pageAll);
  record(blockedMessage ? PASS : FAIL, "رسالة محجوب بغياب migration", blockedMessage ? "موجودة بدل بيانات وهمية" : "غير موجودة");
  const fakeData = /\b(mock|fake|dummy|placeholderData|sampleData)\b/i.test(pageAll);
  record(fakeData ? FAIL : PASS, "لا بيانات وهمية في الصفحة", fakeData ? "وجدت مؤشرات بيانات تجريبية" : "لا mock/fake/dummy");
  const counters = ["مكتشفة", "معالجة", "قيد المعالجة", "فاشلة", "مستخرجة", "جديدة", "مكررة", "إجابات من المصدر", "إجابات AI", "تحتاج مراجعة"];
  const missingCounters = counters.filter((c) => !pageAll.includes(c));
  record(
    missingCounters.length === 0 ? PASS : FAIL,
    "عدّادات اللوحة العشرة",
    missingCounters.length === 0 ? "كلها معروضة" : `ناقص: ${missingCounters.join("، ")}`
  );
}
const shellText = read("src/app/owner/owner-shell.tsx") ?? "";
record(
  shellText.includes("/owner/ingestion") ? PASS : BLOCKED,
  "رابط الاستيراد في تنقّل owner",
  shellText.includes("/owner/ingestion") ? "موجود في owner-shell" : "غير موجود في owner-shell"
);

/* --- env.example والتوثيق --- */
const envExample = read("env.example") ?? "";
for (const name of [
  "GOOGLE_DRIVE_FOLDER_ID",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GOOGLE_OAUTH_REFRESH_TOKEN",
  "CRON_SECRET",
]) {
  record(envExample.includes(name) ? PASS : BLOCKED, `env.example: ${name}`, envExample.includes(name) ? "" : "غير موثّق");
}
const docs = read("docs/ingestion.md");
if (docs === null) {
  record(BLOCKED, "docs/ingestion.md", "غير موجود");
} else {
  record(PASS, "docs/ingestion.md موجود", "");
  for (const [label, pattern] of [
    ["جدولة الـcron وCRON_SECRET", /CRON_SECRET/],
    ["إعداد Drive بقراءة فقط", /drive\.readonly|قراءة فقط/],
    ["تطبيق migration يدويًا بعد موافقة المالك", /migration/],
    ["بوابة الحقوق وNEEDS_REVIEW", /NEEDS_REVIEW/],
    ["لا حذف / حماية البيانات", /لا حذف|ما بيحذفش|لا تُحذف/],
    ["متطلبات متبقية", /متبقية/],
  ]) {
    record(pattern.test(docs) ? PASS : FAIL, `التوثيق: ${label}`, "");
  }
}

/* --- أدلة ثابتة من مكتبة الاستيراد (للحالات تحت) --- */
const driveText = read("src/lib/ingestion/drive.ts") ?? "";
const rightsText = read("src/lib/ingestion/rights.ts") ?? "";
const dedupText = read("src/lib/ingestion/dedup.ts") ?? "";
const storeText = read("src/lib/ingestion/store.ts") ?? "";
const ownerApiText = read("src/app/api/owner/ingestion/route.ts") ?? "";
const processText = read("src/lib/ingestion/process.ts") ?? "";
const setupDoc = read("docs/google-drive-setup-ar.md") ?? "";
record(/driveConfigReport/.test(driveText) && /غير مهيأ/.test(driveText) ? PASS : FAIL,
  "تقرير إعدادات Drive بالناقص بالاسم", "");
record(/serviceAccountAccessToken/.test(driveText) && /drive\.readonly/.test(driveText) ? PASS : FAIL,
  "دعم service account بـJWT وscope قراءة فقط", "");
record(/testDriveConnection/.test(driveText) && /test_connection/.test(ownerApiText) ? PASS : FAIL,
  "اختبار اتصال آمن (ميتاداتا بس)", "");
record(/processSingleFileTest/.test(processText) && /dryRun/.test(processText) && /stagingBefore/.test(processText) ? PASS : FAIL,
  "اختبار ملف رسمي واحد dry-run ثم staging بعدّ قبل/بعد", "");
record(/مش هنفعّل قبل ضبط Drive/.test(ownerApiText) ? PASS : FAIL,
  "حارس التفعيل: لا enable قبل مفاتيح Drive", "");
record(setupDoc.includes("oauthplayground") && setupDoc.includes("Viewer") && setupDoc.includes("GOOGLE_SERVICE_ACCOUNT_JSON") ? PASS : FAIL,
  "دليل إسلام الدقيق (docs/google-drive-setup-ar.md)", "");

/* ================= حالات القبول الـ 15 ================= */

const has = (text, pattern) => pattern.test(text);

const cases = [
  {
    title: "اكتشاف ملف جديد في مجلد Drive وتسجيله",
    local: driveText
      ? { status: has(driveText, /drive\.readonly/) ? PASS : WARN, note: "عميل Drive بصلاحية قراءة فقط موجود" }
      : { status: BLOCKED, note: "src/lib/ingestion/drive.ts غير موجود" },
    env: "مجلد Drive حقيقي + OAuth صالح + migration مطبّقة",
  },
  {
    title: "عدم إعادة معالجة ملف لم يتغيّر (idempotent)",
    local: {
      status: has(libText, /md5|checksum|fingerprint|hash|modifiedTime|version/i) ? PASS : WARN,
      note: "دليل ثابت: بصمة/نسخة ملف في مكتبة الاستيراد" ,
    },
    env: "تشغيلان متتاليان على نفس المجلد ومقارنة العدّادات",
  },
  {
    title: "اكتشاف نسخة معدّلة من ملف وإعادة معالجتها دون تكرار أسئلتها",
    local: {
      status: has(libText, /modified|changes|revision|version/i) ? PASS : WARN,
      note: "دليل ثابت: تتبّع تعديل/تغيّرات في المكتبة",
    },
    env: "تعديل ملف في Drive تجريبي وإعادة الفحص",
  },
  {
    title: "استخراج أسئلة واختيارات من PDF نصي",
    local: {
      status: has(libText, /extract/i) ? PASS : BLOCKED,
      note: "دليل ثابت: مرحلة/كود استخراج في المكتبة",
    },
    env: "PDF نصي حقيقي + Gemini + قاعدة بيانات staging",
  },
  {
    title: "استخراج أسئلة من PDF مصوّر (Vision/OCR) مع الأشكال",
    local: {
      status: has(libText, /vision|ocr|image|page.*render|render.*page/i) ? PASS : WARN,
      note: "دليل ثابت: مسار صور/Vision في المكتبة",
    },
    env: "PDF مصوّر حقيقي + Gemini Vision",
  },
  {
    title: "إجابة مطبوعة في المصدر تُحفظ موسومة كإجابة مصدر",
    local: {
      status: has(libText, /source.*answer|printed|answer_status|official/i) ? PASS : WARN,
      note: "دليل ثابت: تمييز إجابة المصدر في العقود/المكتبة",
    },
    env: "مصدر فيه إجابات مطبوعة وفحص الوسم في قاعدة البيانات",
  },
  {
    title: "غياب إجابة المصدر يولّد إجابة AI موسومة صراحة كـ AI",
    local: {
      status: has(libText, /derived|ai.*answer|solve/i) ? PASS : WARN,
      note: "دليل ثابت: مرحلة حل/إجابة مشتقة في المكتبة",
    },
    env: "مصدر بلا إجابات + Gemini وفحص وسم الإجابة",
  },
  {
    title: "كشف السؤال المكرر وعدم إدخاله مرتين",
    local: dedupText
      ? { status: PASS, note: "src/lib/ingestion/dedup.ts موجود" }
      : { status: BLOCKED, note: "لا وحدة dedup ظاهرة" },
    env: "نفس الأسئلة من ملفين/تشغيلين ومقارنة بنك الأسئلة",
  },
  {
    title: "بوابة الحقوق: تجاري غير موثّق يُحجز NEEDS_REVIEW ولا يُخدم",
    local: rightsText
      ? {
          status: has(rightsText, /NEEDS_REVIEW/) && has(rightsText, /commercial_unverified/) ? PASS : FAIL,
          note: "rights.ts يحجز commercial_unverified في NEEDS_REVIEW",
        }
      : { status: BLOCKED, note: "src/lib/ingestion/rights.ts غير موجود" },
    env: "ملف تجاري في Drive تجريبي والتأكد إنه ما وصلش للطلاب",
  },
  {
    title: "رسمي/داخلي/مرخّص موثّق يمرّ للاستخراج والنشر",
    local: rightsText
      ? {
          status: ["official", "internal", "licensed"].every((r) => rightsText.includes(r)) ? PASS : FAIL,
          note: "rights.ts يعرف الحالات الثلاث القابلة للخدمة",
        }
      : { status: BLOCKED, note: "src/lib/ingestion/rights.ts غير موجود" },
    env: "ملف رسمي/مرخّص حقيقي وفحص النشر",
  },
  {
    title: "فشل ملف واحد لا يوقف بقية الملفات",
    local: {
      status: has(libText, /FAILED|last_error|attempts/) ? PASS : WARN,
      note: "دليل ثابت: حالة FAILED وآخر خطأ ومحاولات لكل ملف/مهمة",
    },
    env: "دفعة فيها ملف تالف وسط ملفات سليمة",
  },
  {
    title: "الاستكمال بعد انقطاع/مهلة دون فقد تقدم أو تكرار",
    local: {
      status: storeText ? PASS : WARN,
      note: storeText ? "حالة الملفات/المهام محفوظة عبر store.ts" : "لا store.ts ظاهر لحفظ الحالة",
    },
    env: "قطع تشغيل في المنتصف ثم تشغيل تالٍ ومقارنة النتائج",
  },
  {
    title: "Retry Failed يعيد الفاشلة فقط",
    local: {
      status: pageAll.includes("retry_failed") && (apiRoute ?? "").includes("retry_failed") ? PASS : BLOCKED,
      note: "الزر والفعل موجودان في اللوحة والـ API",
    },
    env: "ملفات FAILED حقيقية وضغط الزر ومراقبة الطابور",
  },
  {
    title: "Pause يوقف المراقبة وResume يستأنف وScan Now يفحص فورًا",
    local: {
      status:
        ["scan_now", "pause", "resume"].every((a) => pageAll.includes(a)) &&
        ["scan_now", "pause", "resume"].every((a) => (apiRoute ?? "").includes(a) || libText.includes(a))
          ? PASS
          : BLOCKED,
      note: "الأفعال الثلاثة في اللوحة وعقد الـ API",
    },
    env: "تشغيل فعلي على بيئة فيها Drive وقاعدة بيانات",
  },
  {
    title: "Cron محمي بـ CRON_SECRET واللوحة تعرض الحالة والعدّادات والسجل",
    local: {
      status:
        cronText.includes("CRON_SECRET") && pageText !== null ? PASS : BLOCKED,
      note: "مسار Cron محمي وصفحة اللوحة موجودة (جدولة vercel.json مفحوصة فوق)",
    },
    env: "نشر Vercel فعلي ومراقبة تشغيل ساعي وتحديث «آخر فحص»",
  },
];

console.log("\n== حالات القبول الـ 15 ==");
console.log("(الدليل المحلي فحص ثابت للعقود — لا يُعدّ نجاحًا تشغيليًا؛ كل حالة لسه محتاجة بيئتها الحقيقية)\n");
let needsEnvCount = 0;
cases.forEach((c, i) => {
  needsEnvCount += 1;
  console.log(`${String(i + 1).padStart(2, "0")}. ${c.title}`);
  console.log(`    محليًا: [${c.local.status}] ${c.local.note}`);
  console.log(`    تشغيليًا: [${NEEDS_ENV}] لم يُنفّذ هنا — يحتاج: ${c.env}`);
});

/* ================= الخلاصة ================= */

const fails = contractResults.filter((r) => r.status === FAIL);
const blocked = contractResults.filter((r) => r.status === BLOCKED);
const warns = contractResults.filter((r) => r.status === WARN);
const passes = contractResults.filter((r) => r.status === PASS);
const caseBlocked = cases.filter((c) => c.local.status === BLOCKED || c.local.status === FAIL);

console.log("\n== الخلاصة ==");
console.log(
  `عقود محلية: ${passes.length} ناجح، ${fails.length} فاشل، ${blocked.length} محجوب (ناقص)، ${warns.length} تحذير.`
);
console.log(
  `حالات قبول: ${cases.length} حالة، دليلها المحلي مكتمل في ${cases.length - caseBlocked.length}، ` +
    `و${needsEnvCount} حالة لسه محتاجة بيئة حقيقية (Drive/Gemini/DB) ولم تُدّعَ ناجحة.`
);
if (fails.length > 0) console.log(`فاشل: ${fails.map((r) => r.title).join("؛ ")}`);
if (blocked.length > 0) console.log(`محجوب: ${blocked.map((r) => r.title).join("؛ ")}`);

const contractBad = fails.length > 0 || blocked.length > 0;
if (contractBad) {
  console.log("\nالنتيجة: عقود محلية ناقصة/فاشلة — عالِج المحجوب والفاشل قبل أي إطلاق.");
  process.exit(1);
}
if (strict && needsEnvCount > 0) {
  console.log("\nالنتيجة (--strict): العقود المحلية سليمة، لكن حالات القبول التشغيلية لسه غير منفّذة على بيئة حقيقية.");
  process.exit(1);
}
console.log("\nالنتيجة: العقود المحلية سليمة. القبول التشغيلي الكامل لسه محتاج بيئة حقيقية (راجع docs/ingestion.md قسم 8).");
