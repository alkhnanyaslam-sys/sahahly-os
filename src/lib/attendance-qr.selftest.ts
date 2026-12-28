/**
 * اختبارات وحدة لمنطق كود الحضور المتجدد.
 * تشغيل: npx tsx src/lib/attendance-qr.selftest.ts
 */
process.env.INTERNAL_API_SECRET =
  process.env.INTERNAL_API_SECRET && process.env.INTERNAL_API_SECRET.length >= 32
    ? process.env.INTERNAL_API_SECRET
    : "selftest-secret-selftest-secret-0123456789";

import {
  ATTENDANCE_QR_WINDOW_SECONDS,
  attendanceQrWindow,
  attendanceQrWindowEndsAt,
  isAttendanceQrToken,
  issueAttendanceQrToken,
  verifyAttendanceQrToken,
} from "./attendance-qr";

const STUDENT = "123e4567-e89b-12d3-a456-426614174000";
const OTHER = "123e4567-e89b-12d3-a456-426614174001";
const W = ATTENDANCE_QR_WINDOW_SECONDS * 1000;
// لحظة في أول نافذة بالضبط عشان الحسابات تبقى حتمية.
const T0 = attendanceQrWindowEndsAt(1_700_000_000_000);

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    passed += 1;
    console.log(`ok - ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL - ${name}`);
  }
}

const token = issueAttendanceQrToken(STUDENT, T0);
check("الصيغة NZ1.<id>.<window>.<sig>", /^NZ1\.[0-9a-f-]{36}\.\d+\.[A-Za-z0-9_-]+$/.test(token));
check("isAttendanceQrToken يتعرف عليه", isAttendanceQrToken(token));
check("الكود الثابت مش توكن", !isAttendanceQrToken("ABCD1234"));

const now = verifyAttendanceQrToken(token, T0 + 1000);
check("توكن صالح في نافذته", now.ok && now.studentId === STUDENT);

const prev = verifyAttendanceQrToken(token, T0 + W + 1000);
check("النافذة السابقة مقبولة (تسامح)", prev.ok && prev.studentId === STUDENT);

const expired = verifyAttendanceQrToken(token, T0 + 2 * W + 1000);
check("بعد نافذتين = منتهٍ", !expired.ok && expired.reason === "expired");

const future = verifyAttendanceQrToken(issueAttendanceQrToken(STUDENT, T0 + 3 * W), T0);
check("نافذة مستقبلية مرفوضة", !future.ok && future.reason === "invalid");

// تزوير التوقيع: قلب حرف في منتصف التوقيع (آخر حرف base64url
// بيحمل بتّين بس، فقلبه ممكن يفك لنفس البايتات).
const sigStart = token.lastIndexOf(".") + 1;
const mid = sigStart + 5;
const forgedSig =
  token.slice(0, mid) + (token[mid] === "A" ? "B" : "A") + token.slice(mid + 1);
const forged = verifyAttendanceQrToken(forgedSig, T0 + 1000);
check("توقيع مزوّر مرفوض", !forged.ok && forged.reason === "invalid");

// تبديل الطالب مع نفس التوقيع.
const swapped = token.replace(STUDENT, OTHER);
const swappedResult = verifyAttendanceQrToken(swapped, T0 + 1000);
check("تبديل معرّف الطالب مرفوض", !swappedResult.ok && swappedResult.reason === "invalid");

// سر مختلف لا يتحقق.
const saved = process.env.INTERNAL_API_SECRET;
process.env.INTERNAL_API_SECRET = "another-secret-another-secret-0123456789ab";
const wrongSecret = verifyAttendanceQrToken(token, T0 + 1000);
check("سر مختلف مرفوض", !wrongSecret.ok && wrongSecret.reason === "invalid");
process.env.INTERNAL_API_SECRET = saved;

for (const bad of ["", "NZ1", "NZ1.x.y.z", `NZ2.${STUDENT}.1.abc`, token + ".extra", "NZ1..1."]) {
  const r = verifyAttendanceQrToken(bad, T0);
  check(`صيغة فاسدة مرفوضة: ${JSON.stringify(bad.slice(0, 24))}`, !r.ok);
}

check(
  "النافذة تتقدم كل 15 ثانية",
  attendanceQrWindow(T0 + W) === attendanceQrWindow(T0) + 1
);
check(
  "توكن النافذة التالية مختلف",
  issueAttendanceQrToken(STUDENT, T0) !== issueAttendanceQrToken(STUDENT, T0 + W)
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
