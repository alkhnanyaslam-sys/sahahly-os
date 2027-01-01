import assert from "node:assert";
import {
  buildCompleteMultipartXml,
  estimatedCompressedBytes,
  evaluateVideoGate,
  hashValue,
  parseMultipartPartsXml,
  planMultipartUpload,
  playbackBindMatches,
  playbackBindValue,
  playbackUrl,
  signPlaybackToken,
  sniffAssetKind,
  verifyPlaybackToken,
  videoStorageConfigured,
} from "../src/lib/video-provider";
import { lectureGate, mergeSegments, reactivationSplit, watchedFromSegments } from "../src/lib/video-server";
import { readFileSync } from "node:fs";

// بوابة الضغط: خام 1080p كبير يحتاج ضغط، ومضغوط 720p يعدي.
const raw = evaluateVideoGate({
  mimeType: "video/mp4",
  sizeBytes: 3 * 1024 * 1024 * 1024,
  durationSeconds: 3600,
  width: 1920,
  height: 1080,
});
assert.equal(raw.ok, false, "أكبر من 2GB يترفض قبل الرفع");

const bigButAllowed = evaluateVideoGate({
  mimeType: "video/mp4",
  sizeBytes: 1500 * 1024 * 1024,
  durationSeconds: 3600,
  width: 1920,
  height: 1080,
});
assert.equal(bigButAllowed.ok, true);
assert.equal(bigButAllowed.needsCompression, true, "1080p بمعدل عالي يحتاج ضغط 720p");

const compressed = evaluateVideoGate({
  mimeType: "video/webm",
  sizeBytes: estimatedCompressedBytes(3600),
  durationSeconds: 3600,
  width: 1280,
  height: 720,
});
assert.equal(compressed.ok, true);
assert.equal(compressed.needsCompression, false, "720p بملف الضغط المعتمد يعدي");
assert.ok(
  estimatedCompressedBytes(3600) < 800 * 1024 * 1024,
  "ساعة 720p واضحة بصوت نقي أقل من 800MB"
);

assert.equal(
  evaluateVideoGate({
    mimeType: "application/pdf",
    sizeBytes: 1000,
    durationSeconds: 60,
    width: 1280,
    height: 720,
  }).ok,
  false,
  "نوع غير فيديو يترفض"
);
assert.equal(
  evaluateVideoGate({
    mimeType: "video/mp4",
    sizeBytes: 1000,
    durationSeconds: 121 * 60,
    width: 1280,
    height: 720,
  }).ok,
  false,
  "أطول من الحد يترفض"
);

// فحص ملفات حقيقي من البايتات لا الامتداد.
assert.equal(sniffAssetKind(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])), "pdf");
assert.equal(sniffAssetKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), "png");
assert.equal(sniffAssetKind(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), null, "تنفيذي يترفض");

// من غير مفاتيح: حالة غير مفعّلة آمنة، لا توكن ولا تخزين.
if (!process.env.VIDEO_R2_ACCOUNT_ID) {
  assert.equal(videoStorageConfigured(), false);
  assert.equal(
    signPlaybackToken({
      lectureId: "l",
      studentId: "s",
      portalUserId: "u",
      sessionId: "x",
      deviceHash: "d",
      key: "k",
    }),
    null
  );
}

// مقاطع المشاهدة الفعلية بتندمج والتقديم السريع ما بيضخّمش النسبة.
const segments = mergeSegments([[0, 60]], 55, 120);
assert.deepEqual(segments, [[0, 120]]);
assert.equal(watchedFromSegments(segments), 120);
assert.notEqual(hashValue("NZV-ABC"), hashValue("NZV-ABD"));

// إعادة التفعيل: المالك وحده يصدر الكود وفلوسه للمالك، ونسبة المدرس اختيارية.
assert.deepEqual(reactivationSplit(20, 0), { teacherSharePct: 0, teacherCommission: 0, ownerAmount: 20 });
assert.deepEqual(reactivationSplit(20, 25), { teacherSharePct: 25, teacherCommission: 5, ownerAmount: 15 });
assert.deepEqual(reactivationSplit(20, 150), { teacherSharePct: 100, teacherCommission: 20, ownerAmount: 0 });
const teacherApi = readFileSync("src/app/api/video/teacher/route.ts", "utf8");
const teacherUi = readFileSync("src/components/video/VideoTeacher.tsx", "utf8");
const ownerUi = readFileSync("src/components/video/VideoOwner.tsx", "utf8");
assert.ok(teacherApi.includes("create_code_forbidden"), "المدرس ممنوع خادميًا من إصدار الكود");
assert.ok(teacherApi.includes("grant_views_forbidden"), "المدرس ممنوع من منح مرات مجانية تتجاوز إعادة التفعيل");
assert.ok(!teacherUi.includes('action: "create_code"'), "واجهة المدرس لا تصدر أكواد");
assert.ok(ownerUi.includes('action: "create_code"'), "المالك وحده يصدر الكود من واجهته");
for (const marker of ["VideoHero", "VideoMarquee", "SpotlightCard", "MagicStat"]) {
  assert.ok(ownerUi.includes(marker), `Magic ${marker} موجود عند المالك`);
}
for (const marker of ["SpotlightCard", "MagicStat"]) {
  assert.ok(teacherUi.includes(marker), `Magic ${marker} موجود عند المدرس بعد التفعيل`);
}
// قاعدة إسلام: قسم الفيديو المقفول للمدرس قفل وزر طلب/واتساب بس —
// لا شرح أسعار/اتفاق/Cloudflare/نسب، وبعد التفعيل رفع مباشر.
assert.ok(teacherUi.includes("قسم الفيديو مقفول"), "القسم المقفول قفل صامت");
assert.ok(teacherUi.includes("proVideoWhatsAppHref"), "زر واتساب الاحترافية والفيديو موجود");
assert.ok(!teacherUi.includes("Cloudflare"), "لا شرح Cloudflare في واجهة المدرس");
assert.ok(!teacherUi.includes("عرض الإطلاق"), "لا شرح أسعار في واجهة المدرس");
assert.ok(teacherUi.includes("رفع حاجات الحصة"), "بعد التفعيل واجهة رفع مباشرة");
assert.ok(teacherUi.includes("CompressionSteps"), "خطوات بوابة الضغط المتحركة موجودة");
// قرار 2026-12-31: صفر مقعد مشمول، وكل طالب بسعر مقعد فوق الباقة.
assert.ok(ownerUi.includes("المقاعد المشمولة"), "المالك يرى المقاعد المشمولة من المصدر");
assert.ok(ownerUi.includes("كل طالب فيديو"), "المالك يرى سعر كل طالب فوق الباقة");
assert.ok(!ownerUi.includes("الطالب الزيادة"), "لا صياغة طالب إضافي عند المالك");
assert.ok(!ownerUi.includes("useState(50)"), "تفعيل المالك لا يفترض 50 مقعدًا");
assert.ok(teacherApi.includes("settings.included_seats"), "طلب التفعيل يبدأ بالمقاعد المشمولة من الإعدادات");

console.log("video gate selftest: ok");

// ربط التشغيل: توكن بوابة التطبيق لا يعمل منسوخًا بلا كوكي الجهاز،
// والتعديل/الانتهاء يترفضان، والرابط الظاهر على نطاق نظملي نفسه.
{
  const saved = { ...process.env };
  Object.assign(process.env, {
    VIDEO_R2_ACCOUNT_ID: "acct",
    VIDEO_R2_ACCESS_KEY_ID: "access",
    VIDEO_R2_SECRET_ACCESS_KEY: "secret",
    VIDEO_R2_BUCKET: "bucket",
    VIDEO_PLAYBACK_SECRET: "playback-secret-for-selftest",
  });
  const claims = {
    lectureId: "lecture",
    studentId: "student",
    portalUserId: "portal",
    sessionId: "session",
    deviceHash: "device",
    key: "lectures/test.mp4",
  };
  const token = signPlaybackToken(claims, 900);
  assert.ok(token);
  assert.equal(verifyPlaybackToken(token)?.sessionId, "session");
  assert.equal(verifyPlaybackToken(`${token}x`), null, "توكن معدل يترفض");
  assert.equal(verifyPlaybackToken(signPlaybackToken(claims, -1)), null, "توكن منتهي يترفض");
  assert.ok(playbackUrl(token).startsWith("/api/video/play?t="), "رابط التشغيل على نطاق نظملي");
  const bind = playbackBindValue("portal", "session", "device");
  assert.ok(bind);
  assert.equal(playbackBindMatches(bind, "portal", "session", "device"), true);
  assert.equal(playbackBindMatches(undefined, "portal", "session", "device"), false, "نسخ الرابط بلا كوكي يترفض");
  assert.equal(playbackBindMatches(bind, "portal", "session", "other-device"), false, "جهاز آخر يترفض");
  process.env = saved;
}
const studentVideoApi = readFileSync("src/app/api/video/student/route.ts", "utf8");
const playApi = readFileSync("src/app/api/video/play/route.ts", "utf8");
const studentAssessmentApi = readFileSync("src/app/api/student/assessments/[id]/route.ts", "utf8");
assert.ok(studentVideoApi.includes("HttpOnly; Secure; SameSite=Lax"), "كوكي ربط الجهاز HttpOnly");
assert.ok(playApi.includes("requireApiStudent"), "بوابة التشغيل تطلب جلسة الطالب");
assert.ok(playApi.includes('headers: range ? { range }'), "Range يمر كما هو");
assert.ok(teacherApi.includes("duration_minutes: input.durationMinutes"), "واجب/امتحان المحاضرة بمدة");
assert.ok(teacherApi.includes("deadline: new Date(deadlineMs).toISOString()"), "واجب/امتحان المحاضرة بموعد");
assert.ok(teacherApi.includes('published_at: lecture.status === "published"'), "النشر مرتبط بنشر المحاضرة");
assert.ok(teacherUi.includes("مدة الحل بالدقائق") && teacherUi.includes("آخر موعد للتسليم"), "المدرس يحدد المدة والموعد");
assert.ok(studentAssessmentApi.includes("واجب/امتحان المحاضرة لطلاب مقاعد الفيديو بس"), "غير المؤهل بمقعد يترفض خادميًا");

// كورسات مرتبة وقفل المحاضرة التالية حتى تسليم المطلوب فقط.
void (async () => {
  const prev = { id: "prev", title: "الأولى", course_id: "course", sort_order: 0, created_at: "2027-01-01T00:00:00Z", homework_assessment_id: "hw", exam_assessment_id: "ex" };
  const current = { id: "next", teacher_id: "teacher", group_id: "group", course_id: "course", sort_order: 1, created_at: "2027-01-01T01:00:00Z" };
  const fake = (attempts: any[], assessments: any[]) => ({
    from(table: string) {
      const rows = table === "video_lectures" ? [prev] : table === "assessments" ? assessments : attempts;
      const chain: any = { select: () => chain, eq: () => chain, neq: () => chain, gt: () => chain, is: () => chain, in: () => chain, limit: async () => ({ data: rows }), then: (resolve: any) => resolve({ data: rows }) };
      return chain;
    },
  });
  const published = [
    { id: "hw", title: "واجب الأولى", published_at: "2027-01-01", archived_at: null },
    { id: "ex", title: "امتحان الأولى", published_at: "2027-01-01", archived_at: null },
  ];
  let gate = await lectureGate(current, "roster", "portal", fake([], published));
  assert.equal(gate.locked, true); assert.equal(gate.missing.length, 2);
  gate = await lectureGate(current, "roster", "portal", fake([
    { assessment_id: "hw", status: "submitted", roster_student_id: "roster", student_id: "portal" },
  ], published));
  assert.equal(gate.locked, true); assert.deepEqual(gate.missing.map((row) => row.kind), ["exam"]);
  gate = await lectureGate(current, "roster", "portal", fake([
    { assessment_id: "hw", status: "submitted", roster_student_id: "roster", student_id: "portal" },
    { assessment_id: "ex", status: "approved", roster_student_id: "roster", student_id: "portal" },
  ], published));
  assert.equal(gate.locked, false);
  gate = await lectureGate(current, "roster", "portal", fake([], []));
  assert.equal(gate.locked, false, "لا واجب/امتحان منشور = لا قفل بلا سبب");
  const migration = readFileSync("supabase/migrations/090_video_courses_gating.sql", "utf8");
  assert.ok(migration.includes("محاضرات سابقة"), "المحاضرات القديمة تنتقل لكورس سابق");
  assert.ok(teacherUi.includes("كورساتك وباكيدجاتك") && teacherUi.includes("صورة غلاف الكورس"));
  const studentUi = readFileSync("src/components/video/VideoStudent.tsx", "utf8");
  assert.ok(studentUi.includes("كورساتك") && studentUi.includes("المحاضرة دي مقفولة"));
})();


// رفع مستمر عبر التنقل وقابل للاستئناف: خطة أجزاء صحيحة، XML مرتب،
// مزود عالمي في لوحة المدرس، وحفظ محلي/idempotency على نفس المحاضرة.
{
  assert.deepEqual(planMultipartUpload(1), [
    { partNumber: 1, start: 0, end: 1, sizeBytes: 1 },
  ]);
  const twentyMiB = 20 * 1024 * 1024;
  const plan = planMultipartUpload(twentyMiB);
  assert.equal(plan.length, 3);
  assert.equal(plan.reduce((sum, part) => sum + part.sizeBytes, 0), twentyMiB);
  assert.ok(plan.slice(0, -1).every((part) => part.sizeBytes >= 5 * 1024 * 1024));
  assert.equal(planMultipartUpload(6 * 1024 * 1024, 1024).length, 2, "حجم جزء أقل من حد R2 يترفع للحد الآمن");
  const parsed = parseMultipartPartsXml(
    "<ListPartsResult><Part><PartNumber>2</PartNumber><ETag>&quot;b&quot;</ETag><Size>4</Size></Part><Part><PartNumber>1</PartNumber><ETag>&quot;a&quot;</ETag><Size>8</Size></Part></ListPartsResult>"
  );
  assert.deepEqual(parsed.map((part) => part.partNumber), [1, 2]);
  const completeXml = buildCompleteMultipartXml([...parsed].reverse());
  assert.ok(completeXml.indexOf("<PartNumber>1</PartNumber>") < completeXml.indexOf("<PartNumber>2</PartNumber>"));
  const providerUi = readFileSync("src/components/video/VideoUploadProvider.tsx", "utf8");
  const dashboardLayout = readFileSync("src/app/dashboard/layout.tsx", "utf8");
  const migration091 = readFileSync("supabase/migrations/091_video_upload_resume.sql", "utf8");
  assert.ok(dashboardLayout.includes("<VideoUploadProvider>"), "مدير الرفع يعيش في تخطيط اللوحة لا صفحة الفيديو");
  assert.ok(providerUi.includes("indexedDB.open") && providerUi.includes("nazemly-video-uploads"), "الملف والحالة محفوظان محليًا للاستئناف بعد التحديث");
  assert.ok(providerUi.includes('action: "upload_session"') && providerUi.includes("XMLHttpRequest"), "استئناف أجزاء مع تقدم حقيقي");
  assert.ok(providerUi.includes("ارجع للمحاضرة") && providerUi.includes("beforeunload"), "مؤشر عالمي قابل للعودة وتحذير مغادرة");
  assert.ok(teacherUi.includes("uploads.startUpload") && !teacherUi.includes('fetch(uploadUrl, { method: "PUT"'), "واجهة المدرس لا ترفع PUT واحدًا مرتبطًا بالصفحة");
  assert.ok(teacherApi.includes("client_upload_id") && teacherApi.includes("resumed: true"), "إعادة المحاولة ترجع لنفس المحاضرة");
  assert.ok(migration091.includes("video_lectures_teacher_client_upload_idx") && migration091.includes("upload_failed"), "قيد عدم التكرار وحالة الفشل في قاعدة البيانات");
  const providerSource = readFileSync("src/lib/video-provider.ts", "utf8");
  assert.ok(!providerSource.includes(".localeCompare("), "ترتيب SigV4 بايت-ببايت لا localeCompare");
}
