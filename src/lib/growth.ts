/**
 * نمو المبيعات — حسابات نقية قابلة للاختبار.
 * الخطة الهجينة (قرار إسلام 2026-12-28): سعر قائمة حقيقي، وسعر إطلاق
 * تأسيسي بلا كود، وبكود مدرس على أول دفعة سعر ثابت أقل وعمولة مدرس
 * ثابتة مؤجلة الصرف. لا خصم ولا عمولة على التجديدات.
 * الأسعار والعمولات الحية في billing_plans؛ الثوابت هنا fallback وعرض.
 */

export { PROMO_SENTENCE } from "@/lib/pricing";

export function fixedCommissionForPlan(
  planCode: string | null | undefined,
  durationDays: number | null | undefined
): number {
  if (planCode === "camp") return 40;
  if (planCode === "smart" && (durationDays ?? 30) > 31) return 60;
  if (planCode === "smart") return 20;
  return 0;
}

/** استحقاق العمولة: ترم بعد 14 يوم استرداد، وغيره بعد أول شهر. */
export function commissionEligibleAt(
  startsAt: Date,
  planCode: string | null | undefined,
  durationDays: number | null | undefined
): Date {
  const days = planCode === "smart" && (durationDays ?? 30) > 31 ? 14 : 30;
  return new Date(startsAt.getTime() + days * 24 * 60 * 60 * 1000);
}

export type CommissionEffectiveStatus =
  | "deferred" | "payable" | "approved" | "paid" | "cancelled";

export function commissionEffectiveStatus(
  status: string,
  eligibleAt: string | null | undefined,
  now: Date = new Date()
): CommissionEffectiveStatus {
  if (status === "pending") {
    const at = eligibleAt ? Date.parse(eligibleAt) : NaN;
    return Number.isFinite(at) && at > now.getTime() ? "deferred" : "payable";
  }
  if (status === "approved" || status === "paid" || status === "cancelled") return status;
  return "payable";
}

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,23}$/;

export function normalizePromoCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  return CODE_PATTERN.test(code) ? code : null;
}

/** كود مقروء من معرّف المدرس: ثابت، من غير ما يكشف بيانات شخصية. */
export function promoCodeForTeacher(teacherId: string): string {
  let hash = 5381;
  for (let i = 0; i < teacherId.length; i++) {
    hash = ((hash << 5) + hash + teacherId.charCodeAt(i)) >>> 0;
  }
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let suffix = "";
  let value = hash;
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[value % alphabet.length];
    value = Math.floor(value / alphabet.length) + i * 7;
  }
  return `NZM-${suffix}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function discountedAmount(listAmount: number, discountPercent: number): {
  amount: number;
  discount: number;
} {
  const percent = Math.min(90, Math.max(0, discountPercent || 0));
  const discount = round2((listAmount * percent) / 100);
  return { amount: round2(listAmount - discount), discount };
}

/** أهلية خصم البرومو: مرة واحدة على أول دفع فقط، زي عمولة المدرس بالظبط. */
export type StudentPromoEligibility =
  | { eligible: true }
  | { eligible: false; reason: "already_paid" | "pending_promo" };

export function studentPromoEligibility(input: {
  priorPaidInvoices: number;
  pendingPromoInvoices: number;
}): StudentPromoEligibility {
  if (input.priorPaidInvoices > 0) return { eligible: false, reason: "already_paid" };
  if (input.pendingPromoInvoices > 0) return { eligible: false, reason: "pending_promo" };
  return { eligible: true };
}

export function commissionAmount(paidAmount: number, commissionPercent: number): number {
  const percent = Math.min(90, Math.max(0, commissionPercent || 0));
  return round2((paidAmount * percent) / 100);
}

export function referralUrl(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/r/${encodeURIComponent(code)}`;
}

/** مصدر الاكتساب كما يتخزن: قيم قصيرة نظيفة بس، بلا بيانات شخصية. */
export function sanitizeSource(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  return clean || "direct";
}

export interface FunnelRow {
  key: string;
  attributed: number;
  requests: number;
  paid: number;
  revenue: number;
  discount: number;
  commission: number;
}

export function conversionPercent(paid: number, attributed: number): number {
  if (attributed <= 0) return 0;
  return Math.round((paid / attributed) * 1000) / 10;
}
