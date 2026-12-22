/**
 * حالات فوترة/تفعيل واتساب النقية: فترة الاشتراك، الحالة الفعلية،
 * الخطط الاحتياطية، والإيراد الحقيقي (منح الإدارة مستبعد).
 */
import {
  daysLeft,
  effectiveSubscriptionStatus,
  fallbackPlans,
  nextPeriod,
  planPriceLabel,
  purchasable,
  revenueOf,
} from "../../src/lib/billing";
import { activationRequestHref } from "../../src/lib/wa-link";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS ${name}`);
  else {
    failures += 1;
    console.log(`FAIL ${name}`);
  }
}

const now = new Date("2026-12-22T12:00:00Z");

// تجديد مبكر: بيمدّد من نهاية الاشتراك الساري مش من النهاردة
const early = nextPeriod("2027-01-10T12:00:00Z", 30, now);
check("early renewal extends from current end", early.endsAt.toISOString() === "2027-02-09T12:00:00.000Z");

// اشتراك منتهٍ: بيبدأ من النهاردة
const fresh = nextPeriod("2026-12-01T12:00:00Z", 30, now);
check("expired renewal starts today", fresh.startsAt.getTime() === now.getTime());
check("30 days added", fresh.endsAt.toISOString() === "2027-01-21T12:00:00.000Z");

// من غير اشتراك سابق
check("no prior subscription", nextPeriod(null, 365, now).endsAt.getUTCFullYear() === 2027);

// الحالة الفعلية
check("active not ended", effectiveSubscriptionStatus({ status: "active", ends_at: "2027-01-01T00:00:00Z" }, now) === "active");
check("active but ended = expired", effectiveSubscriptionStatus({ status: "active", ends_at: "2026-12-01T00:00:00Z" }, now) === "expired");
check("cancelled stays cancelled", effectiveSubscriptionStatus({ status: "cancelled", ends_at: "2027-01-01T00:00:00Z" }, now) === "cancelled");
check("none", effectiveSubscriptionStatus(null, now) === "none");
check("days left", daysLeft("2027-01-21T12:00:00Z", now) === 30);

// خطط احتياطية = أسعار pricing.ts الحالية، وid فاضي فمش قابلة للشراء
const teacher = fallbackPlans("teacher");
const starter = teacher.find((p) => p.code === "starter" && p.duration_days === 30);
const center = teacher.find((p) => p.code === "center");
check("fallback starter 499", starter?.price_amount === 499 && starter.id === null);
check("fallback center on request", center?.price_on_request === true && !purchasable(center));
const student = fallbackPlans("student");
check("fallback smart 99 / camp 149 / term 449",
  student.find((p) => p.code === "smart" && p.duration_days === 30)?.price_amount === 99 &&
  student.find((p) => p.code === "smart" && p.duration_days === 180)?.price_amount === 449 &&
  student.find((p) => p.code === "camp")?.price_amount === 149);
check("free not purchasable", !purchasable(student.find((p) => p.code === "free")!));
check("price label", planPriceLabel(starter!) === "499 جنيه / شهر");

// الإيراد: مدفوع مؤكد بس، منح الإدارة والمعلّق والمرفوض بره
check("revenue excludes grants and pending", revenueOf([
  { status: "paid", amount: 350, method: "whatsapp" },
  { status: "paid", amount: 0, method: "owner_grant" },
  { status: "pending", amount: 1000, method: "whatsapp" },
  { status: "rejected", amount: 70, method: "whatsapp" },
  { status: "paid", amount: 70, method: "instapay" },
]) === 420);

// رابط واتساب فيه رقم الطلب والباقة وبيانات الحساب
const href = activationRequestHref({
  kind: "student",
  name: "طالب تجريبي",
  email: "student@example.com",
  planName: "المذاكرة الذكية",
  priceLabel: "99 جنيه / شهر",
  invoiceNumber: "INV-2026-000001",
});
const decoded = decodeURIComponent(href);
check("whatsapp href has invoice + plan + email",
  href.startsWith("https://wa.me/201016295024?text=") &&
  decoded.includes("INV-2026-000001") &&
  decoded.includes("المذاكرة الذكية") &&
  decoded.includes("student@example.com"));

if (failures) {
  console.log(`FAIL billing-cases: ${failures} failing`);
  process.exit(1);
}
console.log("PASS billing-cases all");
