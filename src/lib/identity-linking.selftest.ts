/**
 * اختبارات وحدة لمطابقة الهاتف الكاملة وإثبات جلسة الاسترداد.
 * تشغيل: npx tsx src/lib/identity-linking.selftest.ts
 */
process.env.INTERNAL_API_SECRET =
  process.env.INTERNAL_API_SECRET && process.env.INTERNAL_API_SECRET.length >= 32
    ? process.env.INTERNAL_API_SECRET
    : "selftest-secret-selftest-secret-0123456789";

import { fullPhoneKey, phonesMatchFull } from "./phones";
import { issueRecoveryProof, verifyRecoveryProof } from "./recovery-session";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    passed += 1;
    console.log(`ok - ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL - ${name}`);
  }
}

// مطابقة هاتف كاملة: نفس الرقم بصيغ مصرية مختلفة يتطابق،
// ومشاركة آخر ٩ أرقام بس ما تتطابقش.
check("egyptian formats match", phonesMatchFull("01012345678", "+20 101 234 5678"));
check("bare national matches", phonesMatchFull("1012345678", "201012345678"));
check("last-9 collision does not match", !phonesMatchFull("01012345678", "01112345678"));
check("parent vs student different", !phonesMatchFull("01012345678", "01098765432"));
check("short number rejected", fullPhoneKey("123456789") === null);
check("empty rejected", fullPhoneKey("") === null && fullPhoneKey(null) === null);
check("full international kept", phonesMatchFull("+966512345678", "966512345678"));
check(
  "international last-9 collision rejected",
  !phonesMatchFull("+966512345678", "+201512345678")
);

// إثبات الاسترداد: صالح لصاحبه بس، وينتهي، وما يتزوّرش.
const USER = "123e4567-e89b-12d3-a456-426614174000";
const OTHER = "123e4567-e89b-12d3-a456-426614174001";
const NOW = 1_700_000_000_000;
const proof = issueRecoveryProof(USER, NOW);
check("proof verifies for owner", verifyRecoveryProof(proof, USER, NOW + 60_000));
check("proof rejected for other user", !verifyRecoveryProof(proof, OTHER, NOW + 60_000));
check("proof expires", !verifyRecoveryProof(proof, USER, NOW + 11 * 60_000));
check(
  "tampered proof rejected",
  !verifyRecoveryProof(`${proof.slice(0, -2)}xx`, USER, NOW + 60_000)
);
check("missing proof rejected", !verifyRecoveryProof(null, USER, NOW));
check("garbage proof rejected", !verifyRecoveryProof("abc", USER, NOW));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
