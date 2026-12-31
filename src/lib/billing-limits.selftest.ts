/**
 * اختبارات الباقات والحدود النقية: أسعار حية، برومو، حدود مجانية،
 * انتهاء مدفوع وعودة للمجانية، ومجانية مرة واحدة.
 * تشغيل: npx tsx src/lib/billing-limits.selftest.ts
 */
import assert from "node:assert/strict";
import { FALLBACK_PRICING, PROMO_SENTENCE, foundingOfferSentence, priceSentenceFrom, videoPricingSentence, type PricingShape } from "./pricing";
import {
  PLAN_LIMITS,
  STUDENT_LIMITS,
  resolveStudentPlan,
  resolveTeacherPlan,
} from "./plan-limits";
import {
  commissionEffectiveStatus,
  commissionEligibleAt,
  fixedCommissionForPlan,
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

check("جملة أسعار الطالب: قائمة وإطلاق وبرومو من الشكل الحي", () => {
  const live: PricingShape = {
    ...FALLBACK_PRICING,
    foundingOffer: { enabled: true, endsAt: "2027-01-31T21:59:59.000Z", studentCap: 500, claimed: 0, active: true, remaining: 500 },
  };
  const sentence = priceSentenceFrom("student", live);
  for (const value of ["129", "109", "599", "499", "249", "219", "99", "449", "199", "500"]) {
    assert.ok(sentence.includes(value), `${value} missing: ${sentence}`);
  }
  // تجديد الذكية التأسيسي برقمه صراحة، شغال أو منتهي.
  assert.ok(foundingOfferSentence(live.foundingOffer).includes("تجديد الذكية المقفل 109 جنيهًا"));
  assert.ok(foundingOfferSentence({ ...live.foundingOffer!, active: false }).includes("تجديد الذكية المقفل 109 جنيهًا"));
});

check("بعد انتهاء عرض التأسيس: قائمة بلا كود وبرومو دائم لأول دفعة", () => {
  const ended: PricingShape = {
    ...FALLBACK_PRICING,
    foundingOffer: { enabled: true, endsAt: "2027-01-31T21:59:59.000Z", studentCap: 500, claimed: 500, active: false, remaining: 0 },
  };
  const sentence = priceSentenceFrom("student", ended);
  for (const value of ["129", "599", "249", "99", "449", "199", "البرومو دائم لأول دفعة"]) {
    assert.ok(sentence.includes(value), `${value} missing: ${sentence}`);
  }
  assert.ok(PROMO_SENTENCE.includes("البرومو دائم لأول دفعة حتى بعد انتهاء عرض التأسيس"));
});

check("قرار الفيديو: 1499 لوحدها وصفر مقعد مشمول و30 لكل طالب", () => {
  assert.equal(FALLBACK_PRICING.video.basePrice, 1499);
  assert.equal(FALLBACK_PRICING.video.includedSeats, 0);
  assert.equal(FALLBACK_PRICING.video.seatPrice, 30);
  const sentence = videoPricingSentence(FALLBACK_PRICING.video);
  assert.ok(sentence.includes("1,499"));
  assert.ok(sentence.includes("من غير أي مقعد مشمول"));
  assert.ok(sentence.includes("كل طالب فيديو بـ30"));
  assert.ok(!sentence.includes("طالب إضافي"));
  assert.ok(priceSentenceFrom("teacher", FALLBACK_PRICING).includes(sentence));
});

check("حدود المجانية زي وعد الأسعار بالحرف", () => {
  const free = STUDENT_LIMITS.free;
  assert.equal(free.bankQuizzesPerDay, 2);
  assert.equal(free.questionsPerQuiz, 10);
  assert.equal(free.quizzesPerMonth, 3);
  assert.equal(free.filesPerMonth, 2);
  assert.equal(free.filesLifetime, true);
  assert.equal(free.pdfPagesPerFile, 10);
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

check("حدود الاستهلاك النهائية طالب ومدرس", () => {
  assert.deepEqual(
    [STUDENT_LIMITS.free.assistantPerDay, STUDENT_LIMITS.free.assistantPerMonth, STUDENT_LIMITS.free.summariesPerDay, STUDENT_LIMITS.free.summariesPerMonth],
    [10, 100, 1, 5]
  );
  assert.deepEqual(
    [STUDENT_LIMITS.smart.assistantPerDay, STUDENT_LIMITS.smart.assistantPerMonth, STUDENT_LIMITS.smart.summariesPerDay, STUDENT_LIMITS.smart.summariesPerMonth, STUDENT_LIMITS.smart.quizzesPerMonth, STUDENT_LIMITS.smart.filesPerMonth, STUDENT_LIMITS.smart.studyPlansPerMonth],
    [40, 400, 2, 20, 15, 8, 3]
  );
  assert.deepEqual(
    [STUDENT_LIMITS.camp.assistantPerDay, STUDENT_LIMITS.camp.assistantPerMonth, STUDENT_LIMITS.camp.summariesPerDay, STUDENT_LIMITS.camp.summariesPerMonth, STUDENT_LIMITS.camp.quizzesPerMonth, STUDENT_LIMITS.camp.filesPerMonth, STUDENT_LIMITS.camp.studyPlansPerMonth],
    [80, 1000, 4, 40, 40, 20, 6]
  );
  assert.deepEqual(
    [PLAN_LIMITS.starter.maxPapersPerMonth, PLAN_LIMITS.starter.chatPerDay, PLAN_LIMITS.starter.chatPerMonth, PLAN_LIMITS.starter.summariesPerDay, PLAN_LIMITS.starter.summariesPerMonth, PLAN_LIMITS.starter.examGenerationsPerMonth, PLAN_LIMITS.starter.questionRepairsPerMonth],
    [300, 50, 600, 3, 30, 20, 40]
  );
  assert.deepEqual(
    [PLAN_LIMITS.pro.maxPapersPerMonth, PLAN_LIMITS.pro.chatPerDay, PLAN_LIMITS.pro.chatPerMonth, PLAN_LIMITS.pro.summariesPerDay, PLAN_LIMITS.pro.summariesPerMonth, PLAN_LIMITS.pro.examGenerationsPerMonth, PLAN_LIMITS.pro.questionRepairsPerMonth],
    [1500, 100, 1200, 6, 60, 60, 120]
  );
  assert.deepEqual(
    [PLAN_LIMITS.center.maxPapersPerMonth, PLAN_LIMITS.center.chatPerDay, PLAN_LIMITS.center.chatPerMonth, PLAN_LIMITS.center.summariesPerDay, PLAN_LIMITS.center.summariesPerMonth, PLAN_LIMITS.center.examGenerationsPerMonth, PLAN_LIMITS.center.questionRepairsPerMonth],
    [null, 200, 3000, 15, 200, 200, 400]
  );
});

check("برومو هجين: عمولة ثابتة مؤجلة ثم مستحقة", () => {
  assert.equal(fixedCommissionForPlan("smart", 30), 20);
  assert.equal(fixedCommissionForPlan("smart", 180), 60);
  assert.equal(fixedCommissionForPlan("camp", 30), 40);
  const start = new Date("2026-12-29T00:00:00Z");
  assert.equal(commissionEligibleAt(start, "smart", 30).toISOString(), "2027-01-28T00:00:00.000Z");
  assert.equal(commissionEligibleAt(start, "smart", 180).toISOString(), "2027-01-12T00:00:00.000Z");
  assert.equal(commissionEffectiveStatus("pending", "2027-01-28T00:00:00Z", start), "deferred");
  assert.equal(commissionEffectiveStatus("pending", "2027-01-28T00:00:00Z", new Date("2027-01-28T00:00:00Z")), "payable");
  assert.equal(commissionEffectiveStatus("cancelled", null, start), "cancelled");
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
    { code: "camp", price_amount: 249 },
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
