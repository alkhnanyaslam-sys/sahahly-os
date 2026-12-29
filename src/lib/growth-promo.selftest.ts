/**
 * اختبارات إعدادات برومو لكل مدرس النقية (هجرة 080): افتراضي عالمي،
 * خصم/عمولة نسبة ومبلغ، صفر مقصود، حد استخدام وتواريخ، ولقطة فاتورة
 * لا تتغير بتغيير الإعدادات بعدها.
 * تشغيل: npx tsx src/lib/growth-promo.selftest.ts
 */
import assert from "node:assert/strict";
import {
  commissionFromSnapshot,
  isValidPromoPlanSetting,
  planKeyForPlan,
  promoCodeUsability,
  resolvePromoTerms,
  snapshotPromoTerms,
  type PromoPlanSetting,
} from "./growth";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

const SMART = { code: "smart", duration_days: 30, price_amount: 129, promo_price_amount: 99, commission_amount: 20 };
const TERM = { code: "smart", duration_days: 180, price_amount: 599, promo_price_amount: 449, commission_amount: 60 };
const CAMP = { code: "camp", duration_days: 30, price_amount: 249, promo_price_amount: 199, commission_amount: 40 };

check("مفتاح الباقة: ذكية شهري وترم ومعسكر، وغيرها بلا مفتاح", () => {
  assert.equal(planKeyForPlan("smart", 30), "smart");
  assert.equal(planKeyForPlan("smart", 180), "term");
  assert.equal(planKeyForPlan("camp", 30), "camp");
  assert.equal(planKeyForPlan("free", 30), null);
  assert.equal(planKeyForPlan("pro", 30), null);
});

check("غياب إعداد الباقة = الافتراضي العالمي 99/449/199 وعمولة 20/60/40", () => {
  for (const [plan, finalAmount, commission] of [
    [SMART, 99, 20],
    [TERM, 449, 60],
    [CAMP, 199, 40],
  ] as const) {
    const terms = resolvePromoTerms(plan, null);
    assert.equal(terms.customized, false);
    assert.equal(terms.finalAmount, finalAmount);
    assert.equal(terms.discountAmount, plan.price_amount - finalAmount);
    assert.equal(terms.commissionAmount, commission);
  }
});

check("خصم نسبة من القائمة وعمولة نسبة من المدفوع فعليًا", () => {
  const setting: PromoPlanSetting = {
    plan_key: "smart",
    discount_kind: "percent", discount_value: 50,
    commission_kind: "percent", commission_value: 10,
  };
  const terms = resolvePromoTerms(SMART, setting);
  assert.equal(terms.customized, true);
  assert.equal(terms.finalAmount, 64.5);
  assert.equal(terms.discountAmount, 64.5);
  assert.equal(terms.commissionAmount, 6.45);
});

check("خصم مبلغ يطرح من القائمة وعمولة مبلغ ثابتة لا تتجاوز المدفوع", () => {
  const terms = resolvePromoTerms(SMART, {
    plan_key: "smart",
    discount_kind: "amount", discount_value: 29,
    commission_kind: "amount", commission_value: 150,
  });
  assert.equal(terms.finalAmount, 100);
  assert.equal(terms.commissionAmount, 100);
});

check("النهائي بين صفر والقائمة: خصم أكبر من القائمة أو 100% يوصله صفرًا", () => {
  const over = resolvePromoTerms(SMART, {
    plan_key: "smart",
    discount_kind: "amount", discount_value: 500,
    commission_kind: "amount", commission_value: 50,
  });
  assert.equal(over.finalAmount, 0);
  assert.equal(over.discountAmount, 129);
  assert.equal(over.commissionAmount, 0);
  const full = resolvePromoTerms(CAMP, {
    plan_key: "camp",
    discount_kind: "percent", discount_value: 100,
    commission_kind: "percent", commission_value: 100,
  });
  assert.equal(full.finalAmount, 0);
  assert.equal(full.commissionAmount, 0);
});

check("صفر عمولة مخصص مقصود بلا fallback، وصفر خصم يعني سعر القائمة", () => {
  const terms = resolvePromoTerms(SMART, {
    plan_key: "smart",
    discount_kind: "percent", discount_value: 0,
    commission_kind: "amount", commission_value: 0,
  });
  assert.equal(terms.finalAmount, 129);
  assert.equal(terms.commissionAmount, 0);
  const snapshot = snapshotPromoTerms(terms);
  assert.equal(snapshot.commission_amount, 0);
  assert.equal(commissionFromSnapshot(snapshot), 0);
  assert.equal(commissionFromSnapshot({ commission_amount: null }), null);
  // صفر عمولة عالمي في billing_plans محترم كمان، مش بيرجع للثابت.
  assert.equal(
    resolvePromoTerms({ ...SMART, commission_amount: 0 }, null).commissionAmount,
    0
  );
});

check("إعداد باقة تانية ما يسرّبش لباقة غيرها", () => {
  const terms = resolvePromoTerms(SMART, {
    plan_key: "camp",
    discount_kind: "percent", discount_value: 90,
    commission_kind: "percent", commission_value: 90,
  });
  assert.equal(terms.customized, false);
  assert.equal(terms.finalAmount, 99);
});

check("صلاحية إعداد: نسبة فوق 100 أو قيمة سالبة مرفوضة", () => {
  const base: PromoPlanSetting = {
    plan_key: "smart",
    discount_kind: "percent", discount_value: 10,
    commission_kind: "amount", commission_value: 5,
  };
  assert.equal(isValidPromoPlanSetting(base), true);
  assert.equal(isValidPromoPlanSetting({ ...base, discount_value: 101 }), false);
  assert.equal(isValidPromoPlanSetting({ ...base, commission_value: -1 }), false);
  assert.equal(
    isValidPromoPlanSetting({ ...base, discount_kind: "amount", discount_value: 1000 }),
    true
  );
});

check("حد الاستخدام والتواريخ والتفعيل يحكموا قابلية الكود", () => {
  const now = new Date("2026-12-29T12:00:00.000Z");
  const open = { is_active: true, valid_from: null, valid_until: null, usage_limit: null };
  assert.deepEqual(promoCodeUsability(open, 9999, now), { usable: true });
  assert.deepEqual(
    promoCodeUsability({ ...open, is_active: false }, 0, now),
    { usable: false, reason: "inactive" }
  );
  assert.deepEqual(
    promoCodeUsability({ ...open, valid_from: "2027-01-01T00:00:00.000Z" }, 0, now),
    { usable: false, reason: "not_started" }
  );
  assert.deepEqual(
    promoCodeUsability({ ...open, valid_until: "2026-12-29T12:00:00.000Z" }, 0, now),
    { usable: false, reason: "expired" }
  );
  assert.deepEqual(
    promoCodeUsability({ ...open, usage_limit: 3 }, 2, now),
    { usable: true }
  );
  assert.deepEqual(
    promoCodeUsability({ ...open, usage_limit: 3 }, 3, now),
    { usable: false, reason: "usage_limit_reached" }
  );
});

check("لقطة الفاتورة لا تتغير لو الإعدادات اتغيرت بعد إنشائها", () => {
  const setting: PromoPlanSetting = {
    plan_key: "term",
    discount_kind: "percent", discount_value: 25,
    commission_kind: "percent", commission_value: 10,
  };
  const snapshot = snapshotPromoTerms(resolvePromoTerms(TERM, setting));
  assert.deepEqual(snapshot, {
    promo_discount_kind: "percent",
    promo_discount_value: 25,
    commission_kind: "percent",
    commission_value: 10,
    commission_amount: 44.93,
  });
  // المالك غيّر الإعداد بعد الفاتورة: شروط جديدة مختلفة، واللقطة ثابتة.
  setting.discount_value = 90;
  setting.commission_value = 0;
  const fresh = resolvePromoTerms(TERM, setting);
  assert.notEqual(fresh.finalAmount, 449.25);
  assert.equal(fresh.commissionAmount, 0);
  assert.equal(snapshot.promo_discount_value, 25);
  assert.equal(commissionFromSnapshot(snapshot), 44.93);
});

console.log(`\n${passed} checks passed`);
