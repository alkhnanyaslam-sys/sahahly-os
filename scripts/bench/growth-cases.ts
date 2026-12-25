import assert from "node:assert";
import {
  commissionAmount,
  conversionPercent,
  discountedAmount,
  normalizePromoCode,
  promoCodeForTeacher,
  referralUrl,
  sanitizeSource,
  studentPromoEligibility,
} from "../../src/lib/growth";

// كود ثابت لكل مدرس ومختلف بين المدرسين
const teacherA = "11111111-1111-1111-1111-111111111111";
const teacherB = "22222222-2222-2222-2222-222222222222";
assert.equal(promoCodeForTeacher(teacherA), promoCodeForTeacher(teacherA));
assert.notEqual(promoCodeForTeacher(teacherA), promoCodeForTeacher(teacherB));
assert.match(promoCodeForTeacher(teacherA), /^NZM-[A-Z0-9]{6}$/);

// تطبيع الكود ورفض الفاضي/القصير
assert.equal(normalizePromoCode(" nzm-abc123 "), "NZM-ABC123");
assert.equal(normalizePromoCode(""), null);
assert.equal(normalizePromoCode("ab"), null);
assert.equal(normalizePromoCode(null), null);

// خصم 20% على باقات الطالب الحالية
assert.deepEqual(discountedAmount(70, 20), { amount: 56, discount: 14 });
assert.deepEqual(discountedAmount(120, 20), { amount: 96, discount: 24 });
assert.deepEqual(discountedAmount(399, 20), { amount: 319.2, discount: 79.8 });
assert.deepEqual(discountedAmount(100, 0), { amount: 100, discount: 0 });

// خصم البرومو على أسعار الطالب الحالية: شهري 99 وترم 449
assert.deepEqual(discountedAmount(99, 20), { amount: 79.2, discount: 19.8 });
assert.deepEqual(discountedAmount(449, 20), { amount: 359.2, discount: 89.8 });

// أهلية الخصم: أول دفع بس — مدفوع سابق يقفله، ومعلّق بالبرومو يقفله مؤقتًا
assert.deepEqual(
  studentPromoEligibility({ priorPaidInvoices: 0, pendingPromoInvoices: 0 }),
  { eligible: true }
);
assert.deepEqual(
  studentPromoEligibility({ priorPaidInvoices: 1, pendingPromoInvoices: 0 }),
  { eligible: false, reason: "already_paid" }
);
assert.deepEqual(
  studentPromoEligibility({ priorPaidInvoices: 0, pendingPromoInvoices: 1 }),
  { eligible: false, reason: "pending_promo" }
);

// عمولة 25% من المدفوع بعد الخصم
assert.equal(commissionAmount(56, 25), 14);
assert.equal(commissionAmount(96, 25), 24);
assert.equal(commissionAmount(0, 25), 0);

// رابط إحالة ومصدر نظيف وتحويل
assert.equal(referralUrl("https://sahahly-os.vercel.app/", "NZM-ABC123"), "https://sahahly-os.vercel.app/r/NZM-ABC123");
assert.equal(sanitizeSource("Facebook Ads!"), "facebookads");
assert.equal(sanitizeSource(""), "direct");
assert.equal(conversionPercent(6, 100), 6);
assert.equal(conversionPercent(0, 0), 0);

console.log("growth cases ok");
