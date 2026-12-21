import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { planAwards, totalAward, DEFAULT_POINT_RULES, rulesToMap } from "./points";
import { signatureMatches, sha256, safeFileName, validateIntent, uploadPath } from "./upload";
import { hashCode, codeMatches, generateOtpCode } from "./otp";
import { parseInboundMessages, parseStatusEvents, verifyWebhookSignature } from "./whatsapp-meta";
import { cairoDateKey } from "./time";
import {
  checkDecision,
  decisionPatch,
  isVerified,
  maskEmail,
  uploadGate,
  verifiedChannels,
} from "./approval";
import { emailOtpConfigured } from "./otp";

/**
 * اختبارات وحدة المسابقة: بتشتغل بـ tsx وحدها، بلا مكتبة اختبار.
 *
 *   npx tsx src/lib/contest/selftest.ts
 *
 * المبدأ: اختبار مش قادر يتشغّل في المستودع هو اختبار مش موجود. أي فشل
 * بيوقف بكود خروج 1، واللي محتاج بيئة معينة بيتخطى نفسه ويقول إنه اتخطى.
 */

let passed = 0;
const failures: string[] = [];

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${name}: ${message}`);
    console.error(`FAIL ${name}\n     ${message}`);
  }
}

check("النقاط: المحتوى الجديد والدرجات العالية بياخدوا النصاب الكامل", () => {
  const lines = planAwards({ quality: 90, clarity: 80, completeness: 85, confidence: 0.9, subject: "الفيزياء" });
  assert.equal(totalAward(lines), 45);
  assert.deepEqual(
    lines.map((l) => l.event_type),
    ["unique_content", "quality", "clarity", "completeness", "classification"]
  );
});

check("النقاط: درجة ضعيفة ما بتاخدش نقاط جودة", () => {
  const lines = planAwards({ quality: 30, clarity: 20, completeness: 10, confidence: 0.2, subject: null });
  assert.equal(totalAward(lines), 20, "المحتوى الجديد بس");
});

check("النقاط: ثقة متوسطة بتاخد نص نقاط التصنيف", () => {
  const lines = planAwards({ quality: 80, clarity: 80, completeness: 80, confidence: 0.65, subject: "كيمياء" });
  const classification = lines.find((l) => l.event_type === "classification");
  assert.equal(classification?.points, Math.floor(DEFAULT_POINT_RULES.classification / 2));
});

check("النقاط: بلا مادة مفيش نقاط تصنيف ولو الثقة عالية", () => {
  const lines = planAwards({ quality: 80, clarity: 80, completeness: 80, confidence: 1, subject: null });
  assert.equal(lines.some((l) => l.event_type === "classification"), false);
});

check("النقاط: الأوزان بتيجي من القواعد مش من الكود", () => {
  const rules = rulesToMap([
    { id: "1", contest_id: null, rule_key: "unique_content", points: 50, is_active: true },
    { id: "2", contest_id: null, rule_key: "quality", points: 0, is_active: true },
  ]);
  const lines = planAwards({ quality: 100, clarity: 0, completeness: 0, confidence: 0, subject: null }, rules);
  assert.equal(totalAward(lines), 50);
});

check("الملفات: توقيع PDF حقيقي بيعدي، والامتداد لوحده ما بيعديش", () => {
  const pdf = Buffer.from("%PDF-1.7\n....", "latin1");
  assert.equal(signatureMatches(pdf, "application/pdf"), true);
  assert.equal(signatureMatches(Buffer.from("hello world!!", "latin1"), "application/pdf"), false);
});

check("الملفات: توقيعات الصور", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);
  assert.equal(signatureMatches(jpeg, "image/jpeg"), true);
  assert.equal(signatureMatches(png, "image/png"), true);
  assert.equal(signatureMatches(webp, "image/webp"), true);
  assert.equal(signatureMatches(png, "image/jpeg"), false);
});

check("الملفات: النوع والحجم بيتحققوا قبل أي رفع", () => {
  assert.equal(validateIntent({ fileName: "a.pdf", mimeType: "application/pdf", fileSize: 1000 }).ok, true);
  assert.equal(validateIntent({ fileName: "a.exe", mimeType: "application/x-msdownload", fileSize: 10 }).ok, false);
  assert.equal(
    validateIntent({ fileName: "big.pdf", mimeType: "application/pdf", fileSize: 26 * 1024 * 1024 }).ok,
    false
  );
  assert.equal(validateIntent({ fileName: "z.pdf", mimeType: "application/pdf", fileSize: 0 }).ok, false);
});

check("الملفات: اسم الملف ما بيحملش مسار ولا رموز", () => {
  assert.equal(safeFileName("../../etc/passwd"), "passwd");
  assert.equal(safeFileName("ملخص الفصل الأول.pdf"), "ملخص-الفصل-الأول.pdf");
  assert.equal(safeFileName("..."), "file");
});

check("الملفات: المسار بيتحسب على السيرفر وبيرتب بالمسابقة والمشارك", () => {
  const path = uploadPath({ contestId: "c1", participantId: "p1", uploadId: "u1", extension: "pdf" });
  assert.equal(path, "contest/c1/p1/u1/original.pdf");
});

check("البصمة: نفس البايتات نفس البصمة، واختلاف بايت بيغيّرها", () => {
  const a = sha256(Buffer.from("same"));
  const b = sha256(Buffer.from("same"));
  const c = sha256(Buffer.from("samf"));
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[a-f0-9]{64}$/);
});

check("الكود: 6 أرقام دائمًا", () => {
  for (let i = 0; i < 50; i += 1) {
    assert.match(generateOtpCode(), /^[0-9]{6}$/);
  }
});

check("الكود: المقارنة بتنجح للصح وبتفشل للغلط", () => {
  process.env.INTERNAL_API_SECRET = "x".repeat(40);
  const hash = hashCode("participant-1", "123456");
  assert.equal(codeMatches("participant-1", "123456", hash), true);
  assert.equal(codeMatches("participant-1", "123457", hash), false);
  assert.equal(codeMatches("participant-2", "123456", hash), false, "نفس الكود لمشارك تاني مش صالح");
});

check("الكود: بلا سرّ ما بيتخزنش، بيرمي خطأ صريح", () => {
  const saved = process.env.INTERNAL_API_SECRET;
  delete process.env.INTERNAL_API_SECRET;
  assert.throws(() => hashCode("p", "123456"));
  process.env.INTERNAL_API_SECRET = saved;
});

check("التوقيع: webhook بتوقيع صح بيعدي، وتوقيع غلط بيترفض", () => {
  const secret = "app-secret";
  const body = JSON.stringify({ entry: [] });
  const good = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifyWebhookSignature(body, good, secret), true);
  assert.equal(verifyWebhookSignature(body, good, "other"), false);
  assert.equal(verifyWebhookSignature(body, null, secret), false);
  assert.equal(verifyWebhookSignature(body, good, null), false, "بلا سرّ مفيش قبول");
  assert.equal(verifyWebhookSignature(body + " ", good, secret), false, "الجسم الخام بيتحسب كما هو");
});

check("الـ webhook: بيقرا الحالات ويسيب أي شكل تاني", () => {
  const payload = {
    entry: [
      {
        changes: [
          {
            value: {
              statuses: [
                { id: "wamid.ABC", status: "delivered", recipient_id: "201000000000", timestamp: "1797824000" },
                { id: 5, status: "read" },
              ],
            },
          },
        ],
      },
    ],
  };
  const events = parseStatusEvents(payload);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.messageId, "wamid.ABC");
  assert.equal(events[0]?.status, "delivered");
  assert.deepEqual(parseStatusEvents(null), []);
  assert.deepEqual(parseStatusEvents({ entry: "nope" }), []);
});

check("webhook: الرسائل الواردة (الطالب بيبعت الكود) بتتقري من غير افتراضات", () => {
  const payload = {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                { id: "wamid.IN1", from: "201016295024", type: "text", timestamp: "1766300000", text: { body: "كود المسابقة: 483920" } },
                { id: "wamid.IN2", from: "201000000000", type: "image", timestamp: "1766300001" },
              ],
            },
          },
        ],
      },
    ],
  };
  const messages = parseInboundMessages(payload);
  assert.equal(messages.length, 2);
  assert.equal(messages[0]?.from, "201016295024");
  assert.equal(messages[0]?.text, "كود المسابقة: 483920");
  // رسالة مش نص بترجع null ومش بتفشل — اللي فوق بيتعامل معاها بأمان.
  assert.equal(messages[1]?.text, null);
  assert.equal(messages[1]?.type, "image");
  assert.deepEqual(parseInboundMessages(null), []);
  assert.deepEqual(parseInboundMessages({ entry: "nope" }), []);
  // استخراج الكود من نص فيه كلام حواليه.
  assert.equal(messages[0]?.text?.match(/\d{4,8}/)?.[0], "483920");
});

check("يوم القاهرة: منتصف ليل UTC مش منتصف ليل القاهرة", () => {
  const utcLate = new Date("2026-12-21T22:30:00Z"); // 00:30 القاهرة يوم 22
  assert.equal(cairoDateKey(utcLate), "2026-12-22");
  const utcEarly = new Date("2026-12-21T10:00:00Z"); // 12:00 القاهرة يوم 21
  assert.equal(cairoDateKey(utcEarly), "2026-12-21");
});

check("التحقق: أي قناة متأكدة تكفي، وبنعرف القنوات بالاسم", () => {
  assert.equal(isVerified({ email_verified_at: null, whatsapp_verified_at: null }), false);
  assert.equal(isVerified({ email_verified_at: "2026-12-21T00:00:00Z", whatsapp_verified_at: null }), true);
  assert.equal(isVerified({ email_verified_at: null, whatsapp_verified_at: "2026-12-21T00:00:00Z" }), true);
  assert.deepEqual(
    verifiedChannels({ email_verified_at: "x", whatsapp_verified_at: "y" }),
    ["email", "whatsapp"]
  );
  assert.deepEqual(verifiedChannels({ email_verified_at: null, whatsapp_verified_at: null }), []);
});

check("البوابة: متأكد بس لسه مستني موافقة مش بيرفع", () => {
  const gate = uploadGate({
    participant_status: "registered",
    email_verified_at: "2026-12-21T00:00:00Z",
    whatsapp_verified_at: null,
  });
  assert.deepEqual(gate, { ok: false, reason: "awaiting_approval" });
});

check("البوابة: غير متأكد بيرفع لأ، والسبب unverified", () => {
  const gate = uploadGate({
    participant_status: "registered",
    email_verified_at: null,
    whatsapp_verified_at: null,
  });
  assert.deepEqual(gate, { ok: false, reason: "unverified" });
});

check("البوابة: active بس اللي بيرفع، والمرفوض والمسحوب أسبابهم صريحة", () => {
  assert.deepEqual(
    uploadGate({ participant_status: "active", email_verified_at: null, whatsapp_verified_at: "x" }),
    { ok: true }
  );
  assert.deepEqual(
    uploadGate({ participant_status: "disqualified", email_verified_at: "x", whatsapp_verified_at: null }),
    { ok: false, reason: "rejected" }
  );
  assert.deepEqual(
    uploadGate({ participant_status: "withdrawn", email_verified_at: "x", whatsapp_verified_at: null }),
    { ok: false, reason: "withdrawn" }
  );
});

check("القرار: موافقة على غير متأكد مرفوضة", () => {
  assert.deepEqual(
    checkDecision("approve", {
      participant_status: "registered",
      email_verified_at: null,
      whatsapp_verified_at: null,
    }),
    { ok: false, reason: "unverified" }
  );
});

check("القرار: موافقة على متأكد بتفعّل، والقرار المكرر سببه صريح", () => {
  assert.deepEqual(
    checkDecision("approve", {
      participant_status: "registered",
      email_verified_at: "x",
      whatsapp_verified_at: null,
    }),
    { ok: true, status: "active" }
  );
  assert.deepEqual(
    checkDecision("approve", {
      participant_status: "active",
      email_verified_at: "x",
      whatsapp_verified_at: null,
    }),
    { ok: false, reason: "already_active" }
  );
  assert.deepEqual(
    checkDecision("reject", {
      participant_status: "disqualified",
      email_verified_at: "x",
      whatsapp_verified_at: null,
    }),
    { ok: false, reason: "already_rejected" }
  );
});

check("القرار: الرفض مش محتاج تحقق، وبيوقف المشارك", () => {
  assert.deepEqual(
    checkDecision("reject", {
      participant_status: "registered",
      email_verified_at: null,
      whatsapp_verified_at: null,
    }),
    { ok: true, status: "disqualified" }
  );
});

check("القرار: الحقول المكتوبة بتسجل مين وامتى، والرفض بلا approved_at", () => {
  const now = "2026-12-21T09:00:00.000Z";
  const approved = decisionPatch("approve", "staff-1", "بيانات مظبوطة", now);
  assert.equal(approved.participant_status, "active");
  assert.equal(approved.approved_at, now);
  assert.equal(approved.approved_by, "staff-1");
  assert.equal(approved.status_changed_at, now);
  const rejected = decisionPatch("reject", "staff-1", null, now);
  assert.equal(rejected.participant_status, "disqualified");
  assert.equal(rejected.approved_at, null);
  assert.equal(rejected.decision_note, null);
});

check("البريد المقنّع: بيظهر النطاق وبس، والبريد الغلط بيرجع null", () => {
  assert.equal(maskEmail("eslam@example.com"), "es•••@example.com");
  assert.equal(maskEmail(null), null);
  assert.equal(maskEmail(""), null);
  assert.equal(maskEmail("not-an-email"), null);
});

check("قناة البريد: من غير إعدادات على السيرفر بترجع غير متاحة، مش «اتبعت»", () => {
  assert.equal(emailOtpConfigured(), false);
});

if (failures.length > 0) {
  console.error(`\n${failures.length} فشل من ${passed + failures.length}`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log(`\nكل الاختبارات نجحت: ${passed}`);
process.exit(0);
