/**
 * اختبارات الباقات والحدود النقية: أسعار حية، برومو، حدود مجانية،
 * انتهاء مدفوع وعودة للمجانية، ومجانية مرة واحدة.
 * تشغيل: npx tsx src/lib/billing-limits.selftest.ts
 */
import assert from "node:assert/strict";
import { FALLBACK_PRICING, priceSentenceFrom, type PricingShape } from "./pricing";
import {
  PLAN_LIMITS,
  STUDENT_LIMITS,
  resolveStudentPlan,
  resolveTeacherPlan,
} from "./plan-limits";
import {
  commissionAmount,
  discountedAmount,
  studentPromoEligibility,
} from "./growth";
import { freeReactivationRejection, visibleActivationPlans } from "./free-plan-core";
import { effectiveSubscriptionStatus, nextPeriod, purchasable } from "./billing";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

check("جملة أسعار الطالب بتقرا الشكل الحي مش ثوابت fallback", () => {
  const live: PricingShape = {
    ...FALLBACK_PRICING,
    student: FALLBACK_PRICING.student.map((tier) =>
      tier.id === "camp" ? { ...tier, monthly: 199 } : tier.id === "smart" ? { ...tier, monthly: 119 } : tier
    ),
    term: { price: 499, days: 180 },
  };
  const sentence = priceSentenceFrom("student", live);
  assert.ok(sentence.includes("119"), sentence);
  assert.ok(sentence.includes("499"), sentence);
  assert.ok(sentence.includes("199"), sentence);
  assert.ok(!sentence.includes("149"), sentence);
});

check("حدود المجانية زي وعد الأسعار بالحرف", () => {
  const free = STUDENT_LIMITS.free;
  assert.equal(free.bankQuizzesPerDay, 2);
  assert.equal(free.questionsPerQuiz, 10);
  assert.equal(free.quizzesPerMonth, 3);
  assert.equal(free.filesPerMonth, 2);
  assert.equal(free.filesLifetime, true);
  assert.equal(free.mistakesVisible, 10);
  assert.equal(free.studyPlansPerMonth, 1);
  assert.equal(STUDENT_LIMITS.smart.bankQuizzesPerDay, null);
  assert.equal(STUDENT_LIMITS.camp.questionsPerQuiz, 15);
  assert.equal(STUDENT_LIMITS.smart.mistakesVisible, null);
});

check("حدود المدرس: بداية/احتراف/سنتر", () => {
  assert.equal(PLAN_LIMITS.starter.maxActiveStudents, 150);
  assert.equal(PLAN_LIMITS.starter.maxPapersPerMonth, 300);
  assert.equal(PLAN_LIMITS.starter.maxAssistants, 1);
  assert.equal(PLAN_LIMITS.pro.maxActiveStudents, 600);
  assert.equal(PLAN_LIMITS.pro.maxPapersPerMonth, 1500);
  assert.equal(PLAN_LIMITS.pro.maxAssistants, null);
  assert.equal(PLAN_LIMITS.center.maxActiveStudents, null);
});

check("برومو: خصم 20% ثم عمولة 25% من المدفوع بعد الخصم", () => {
  for (const [list, paid, discount, commission] of [
    [99, 79.2, 19.8, 19.8],
    [449, 359.2, 89.8, 89.8],
    [149, 119.2, 29.8, 29.8],
  ] as const) {
    const priced = discountedAmount(list, 20);
    assert.equal(priced.amount, paid);
    assert.equal(priced.discount, discount);
    assert.equal(commissionAmount(priced.amount, 25), commission);
  }
});

check("برومو مرة واحدة: دفع سابق أو طلب معلّق بالبرومو يقفل الخصم", () => {
  assert.deepEqual(studentPromoEligibility({ priorPaidInvoices: 0, pendingPromoInvoices: 0 }), { eligible: true });
  assert.deepEqual(studentPromoEligibility({ priorPaidInvoices: 1, pendingPromoInvoices: 0 }), { eligible: false, reason: "already_paid" });
  assert.deepEqual(studentPromoEligibility({ priorPaidInvoices: 0, pendingPromoInvoices: 1 }), { eligible: false, reason: "pending_promo" });
});

check("مجانية مرة واحدة: بتختفي من التفعيل وتفعيلها تاني مرفوض", () => {
  const plans = [
    { code: "free", price_amount: 0 },
    { code: "smart", price_amount: 99 },
    { code: "camp", price_amount: 149 },
  ];
  assert.deepEqual(visibleActivationPlans(plans, true).map((p) => p.code), ["smart", "camp"]);
  assert.ok(freeReactivationRejection(plans[0]!));
  assert.equal(freeReactivationRejection(plans[1]!), null);
  assert.equal(purchasable({ is_active: true, price_on_request: false, price_amount: 0 } as never), false);
});

const NOW = new Date("2026-12-28T12:00:00Z");
const past = "2026-12-01T00:00:00Z";
const future = "2027-01-27T00:00:00Z";

check("انتهاء مدفوع الطالب يرجعه مجاني، والساري واليدوي ما بيتلمسوش", () => {
  assert.equal(resolveStudentPlan("smart", { plan_code: "smart", status: "active", ends_at: past }, NOW), "free");
  assert.equal(resolveStudentPlan("camp", { plan_code: "camp", status: "cancelled", ends_at: future }, NOW), "free");
  assert.equal(resolveStudentPlan("camp", { plan_code: "camp", status: "suspended", ends_at: future }, NOW), "free");
  assert.equal(resolveStudentPlan("smart", { plan_code: "smart", status: "active", ends_at: future }, NOW), "smart");
  assert.equal(resolveStudentPlan("camp", null, NOW), "camp");
  assert.equal(resolveStudentPlan("free", { plan_code: "smart", status: "active", ends_at: past }, NOW), "free");
});

check("انتهاء مدفوع المدرس يرجعه لحدود البداية، والساري واليدوي ما بيتلمسوش", () => {
  assert.equal(resolveTeacherPlan("pro", { plan_code: "pro", status: "active", ends_at: past }, NOW), "starter");
  assert.equal(resolveTeacherPlan("center", { plan_code: "center", status: "expired", ends_at: past }, NOW), "starter");
  assert.equal(resolveTeacherPlan("pro", { plan_code: "pro", status: "active", ends_at: future }, NOW), "pro");
  assert.equal(resolveTeacherPlan("pro", null, NOW), "pro");
  assert.equal(resolveTeacherPlan("starter", null, NOW), "starter");
});

check("تجديد مبكر يمدد من النهاية السارية، والمنتهي من النهاردة", () => {
  const early = nextPeriod(future, 30, NOW);
  assert.equal(early.startsAt.toISOString(), new Date(future).toISOString());
  const lapsed = nextPeriod(past, 30, NOW);
  assert.equal(lapsed.startsAt.toISOString(), NOW.toISOString());
  assert.equal(effectiveSubscriptionStatus({ status: "active", ends_at: past }, NOW), "expired");
  assert.equal(effectiveSubscriptionStatus({ status: "active", ends_at: future }, NOW), "active");
});

console.log(`\n${passed} checks passed`);
