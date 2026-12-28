/**
 * اختبار ذاتي لسياسة حدّ المعدّل (بند أمن ٢: fail-open/XFF) — بلا شبكة
 * ولا قاعدة بيانات. التشغيل: npx tsx scripts/rate-limit-selftest.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FAIL_CLOSED_BUCKETS,
  FAIL_OPEN_BUCKETS,
  clientKeyFromHeaders,
  passwordProofKey,
  rateLimitFailureAllows,
} from "../src/lib/rate-limit-policy";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const headers = (map: Record<string, string>) => ({
  get: (name: string) => map[name.toLowerCase()] ?? null,
});

check("آخر قيمة XFF هي المفتاح، والأولى المزوّرة بتتجاهل", () => {
  assert.equal(
    clientKeyFromHeaders(
      headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.9" })
    ),
    "203.0.113.9"
  );
  // تدوير القيمة الأولى ما يغيّرش المفتاح
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": "9.9.9.9, 203.0.113.9" })),
    "203.0.113.9"
  );
});

check("قيمة واحدة ومسافات وفاصلة أخيرة", () => {
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": " 203.0.113.9 " })),
    "203.0.113.9"
  );
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9," })),
    "203.0.113.9"
  );
});

check("IPv6 أخير صالح، وبأقواس وحروف كبيرة بيطبع", () => {
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": "1.2.3.4, 2001:DB8::1" })),
    "2001:db8::1"
  );
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": "[2001:db8::2]" })),
    "2001:db8::2"
  );
});

check("أخيرة غير صالحة: ما نرجعش لقيمة أقدم قابلة للتزوير", () => {
  assert.equal(
    clientKeyFromHeaders(headers({ "x-forwarded-for": "203.0.113.9, garbage" })),
    "unknown"
  );
  assert.equal(
    clientKeyFromHeaders(
      headers({ "x-forwarded-for": "garbage", "x-real-ip": "198.51.100.7" })
    ),
    "198.51.100.7"
  );
});

check("من غير XFF: x-real-ip الصالح، وإلا unknown", () => {
  assert.equal(
    clientKeyFromHeaders(headers({ "x-real-ip": "198.51.100.7" })),
    "198.51.100.7"
  );
  assert.equal(clientKeyFromHeaders(headers({})), "unknown");
  assert.equal(
    clientKeyFromHeaders(headers({ "x-real-ip": "not-an-ip" })),
    "unknown"
  );
});

check("الحساس fail-closed وغير الحساس fail-open، والقائمتين منفصلتين", () => {
  for (const bucket of FAIL_CLOSED_BUCKETS) {
    assert.equal(rateLimitFailureAllows(bucket), false, bucket);
    assert.equal(FAIL_OPEN_BUCKETS.has(bucket), false, bucket);
  }
  for (const bucket of FAIL_OPEN_BUCKETS) {
    assert.equal(rateLimitFailureAllows(bucket), true, bucket);
  }
  for (const bucket of [
    "prove-password-email",
    "verify-email",
    "student-confirm-email",
    "teacher-signup",
    "owner-mfa-manage",
    "contest-otp-verify",
    "submission-create",
    "join-request",
  ]) {
    assert.equal(rateLimitFailureAllows(bucket), false, bucket);
  }
  for (const bucket of [
    "student-chat-minute",
    "ai-global-day",
    "exam-generate",
    "teacher-complete-profile",
  ]) {
    assert.equal(rateLimitFailureAllows(bucket), true, bucket);
  }
  // bucket جديد غير مسجل: fail-closed لحد ما يتسجل صراحة
  assert.equal(rateLimitFailureAllows("brand-new-bucket"), false);
});

check("مفتاح إثبات كلمة السر: بصمة مطبّعة بلا بريد صريح", () => {
  const key = passwordProofKey("  Student@Example.com ");
  assert.equal(key, passwordProofKey("student@example.com"));
  assert.notEqual(key, passwordProofKey("other@example.com"));
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(key.includes("student"), false);
});

check("كل bucket مستخدم في الكود مسجل، وXFF ما بيتقراش بره السياسة", () => {
  const srcRoot = join(process.cwd(), "src");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
    }
  };
  walk(srcRoot);
  const used = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/allowRequest\(\s*"([^"]+)"/g)) {
      used.add(match[1]);
    }
    if (!file.endsWith("rate-limit-policy.ts")) {
      assert.equal(
        text.includes('"x-forwarded-for"'),
        false,
        `x-forwarded-for بره السياسة: ${file}`
      );
    }
  }
  assert.ok(used.size > 40, `buckets لقيناها: ${used.size}`);
  for (const bucket of used) {
    assert.ok(
      FAIL_CLOSED_BUCKETS.has(bucket) || FAIL_OPEN_BUCKETS.has(bucket),
      `bucket غير مسجل في السياسة: ${bucket}`
    );
  }
});

console.log(`\n${passed} checks passed`);
