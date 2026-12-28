/**
 * اختبار ذاتي لفحص same-origin المركزي (بند أمن ١٦) — بلا شبكة
 * ولا قاعدة بيانات. التشغيل: npx tsx scripts/same-origin-selftest.ts
 */
import assert from "node:assert/strict";
import {
  SAME_ORIGIN_EXEMPT_PREFIXES,
  sameOriginDecision,
} from "../src/lib/same-origin";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const base = {
  method: "POST",
  pathname: "/api/student/profile",
  requestOrigin: "https://sahahly-os.vercel.app",
  host: "sahahly-os.vercel.app",
  origin: null as string | null,
  secFetchSite: null as string | null,
};

check("Origin نفس الأصل بيعدي، والغريب بيترفض", () => {
  assert.equal(
    sameOriginDecision({ ...base, origin: "https://sahahly-os.vercel.app" })
      .allowed,
    true
  );
  assert.deepEqual(
    sameOriginDecision({ ...base, origin: "https://evil.example" }),
    { allowed: false, reason: "cross-origin" }
  );
  // نفس المضيف بمنفذ/بروتوكول مختلف = أصل مختلف
  assert.equal(
    sameOriginDecision({ ...base, origin: "http://sahahly-os.vercel.app" })
      .allowed,
    false
  );
  assert.equal(
    sameOriginDecision({ ...base, origin: "not a url" }).allowed,
    false
  );
});

check("مضيف Origin = Host بيعدي حتى لو nextUrl.origin مختلف", () => {
  assert.equal(
    sameOriginDecision({
      ...base,
      requestOrigin: "http://localhost:3217",
      host: "127.0.0.1:3217",
      origin: "http://127.0.0.1:3217",
    }).allowed,
    true
  );
  assert.equal(
    sameOriginDecision({ ...base, host: "other.example", origin: "https://evil.example" })
      .allowed,
    false
  );
});

check("غياب Origin: Sec-Fetch-Site same-origin بس اللي بيعدي", () => {
  assert.deepEqual(
    sameOriginDecision({ ...base, secFetchSite: "same-origin" }),
    { allowed: true, reason: "sec-fetch" }
  );
  for (const site of ["cross-site", "same-site", "none", null]) {
    assert.deepEqual(sameOriginDecision({ ...base, secFetchSite: site }), {
      allowed: false,
      reason: "missing-origin",
    });
  }
});

check("الطرق غير المغيّرة وبره /api ما بتتفحصش", () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    assert.equal(sameOriginDecision({ ...base, method }).allowed, true);
  }
  assert.equal(
    sameOriginDecision({ ...base, pathname: "/student/profile" }).allowed,
    true
  );
});

check("كل الطرق المغيّرة بتتفحص", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(
      sameOriginDecision({ ...base, method, origin: "https://evil.example" })
        .allowed,
      false,
      method
    );
  }
});

check("الاستثناءات الموثقة بتعدي من غير Origin (webhook/cron/داخلي)", () => {
  for (const pathname of [
    "/api/webhooks/whatsapp",
    "/api/whatsapp/webhook",
    "/api/cron/backup",
    "/api/cron/ingestion",
    "/api/cron/counts",
    "/api/contest/process",
    "/api/notifications/dispatch",
    "/api/internal/ai-check",
  ]) {
    assert.deepEqual(
      sameOriginDecision({ ...base, pathname }),
      { allowed: true, reason: "exempt" },
      pathname
    );
  }
  assert.ok(SAME_ORIGIN_EXEMPT_PREFIXES.length >= 6);
});

check("الاستثناء ما بيتمددش لمسار شبيه بالاسم", () => {
  for (const pathname of [
    "/api/contest/process-extra",
    "/api/notifications/dispatch-now",
    "/api/cronx/backup",
    "/api/webhooksx/whatsapp",
  ]) {
    assert.equal(
      sameOriginDecision({ ...base, pathname }).allowed,
      false,
      pathname
    );
  }
});

console.log(`\n${passed} checks passed`);
