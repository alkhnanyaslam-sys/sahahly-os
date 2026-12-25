import assert from "node:assert/strict";
import {
  freeReactivationRejection,
  studentFreeActivated,
  teacherFreeAccess,
  teacherFreeActivated,
  visibleActivationPlans,
} from "../../src/lib/free-plan-core";
import { trialSentence, trialState } from "../../src/lib/student-trial";

// حساب جديد: المجانية لسه ما اتفعلتش قبل إنشاء الحساب، وتتفعّل مرة واحدة عنده.
assert.equal(studentFreeActivated(false), false);
assert.equal(studentFreeActivated(true), true);
assert.equal(teacherFreeActivated({}), false);
assert.equal(teacherFreeActivated({ subscriptionStatus: "trial", trialEndsAt: null }), true);

// مجانية مفعلة: لا تظهر تاني كخيار تفعيل/شراء، والمدفوع بس ظاهر.
const plans = [
  { code: "free", price_amount: 0 },
  { code: "smart", price_amount: 99 },
  { code: "camp", price_amount: 149 },
];
assert.deepEqual(visibleActivationPlans(plans, false).map((p) => p.code), ["free", "smart", "camp"]);
assert.deepEqual(visibleActivationPlans(plans, true).map((p) => p.code), ["smart", "camp"]);

// محاولة تفعيل ثانية مرفوضة خادميًا.
assert.ok(freeReactivationRejection({ code: "free", price_amount: 0 }));
assert.equal(freeReactivationRejection({ code: "smart", price_amount: 99 }), null);

// مدفوع/مجاني بعد أكثر من 7 أيام: لا قفل.
const created = new Date("2026-01-01T00:00:00Z");
const day30 = new Date("2026-01-31T00:00:00Z");
assert.equal(trialState(created, day30, 7).expired, false);
assert.match(trialSentence(trialState(created, day30, 7)), /دائمة/);
assert.deepEqual(teacherFreeAccess({}), { blocked: false, trialEnded: false, readOnly: false });
assert.deepEqual(teacherFreeAccess({ entitlementStatus: "active" }), {
  blocked: false,
  trialEnded: false,
  readOnly: false,
});
assert.equal(teacherFreeAccess({ isSuspended: true }).blocked, true);
assert.equal(teacherFreeAccess({ entitlementStatus: "stopped" }).blocked, true);

console.log("free-plan cases: all passed");
