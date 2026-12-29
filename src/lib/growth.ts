/**
 * نمو المبيعات — حسابات نقية قابلة للاختبار.
 * الخطة الهجينة (قرار إسلام 2026-12-28): سعر قائمة حقيقي، وسعر إطلاق
 * تأسيسي بلا كود، وبكود مدرس على أول دفعة سعر برومو وعمولة مدرس
 * مؤجلة الصرف. لا خصم ولا عمولة على التجديدات.
 * الافتراضي العالمي من billing_plans (برومو 99/449/199 وعمولة
 * 20/60/40)، والمالك يقدر يخصص لكل مدرس ولكل باقة خصمًا وعمولة
 * نسبة أو مبلغًا (هجرة 081)؛ غياب إعداد الباقة = الافتراضي كما هو.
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

/** مفاتيح باقات الطالب القابلة لتخصيص برومو لكل مدرس. */
export type PromoPlanKey = "smart" | "term" | "camp";
export type PromoValueKind = "percent" | "amount";

export const PROMO_PLAN_KEYS: PromoPlanKey[] = ["smart", "term", "camp"];

export const PROMO_PLAN_LABELS: Record<PromoPlanKey, string> = {
  smart: "المذاكرة الذكية — شهري",
  term: "المذاكرة الذكية — ترم",
  camp: "معسكر التفوق — شهري",
};

/** مفتاح الباقة من كودها ومدتها: الذكية الطويلة ترم، وغيرها بلا برومو مخصص. */
export function planKeyForPlan(
  planCode: string | null | undefined,
  durationDays: number | null | undefined
): PromoPlanKey | null {
  if (planCode === "camp") return "camp";
  if (planCode === "smart") return (durationDays ?? 30) > 31 ? "term" : "smart";
  return null;
}

/** إعداد مالك لمدرس وباقة واحدة (صف growth_referral_plan_settings). */
export interface PromoPlanSetting {
  plan_key: PromoPlanKey;
  discount_kind: PromoValueKind;
  discount_value: number;
  commission_kind: PromoValueKind;
  commission_value: number;
}

/** أسعار باقة من billing_plans كما يحتاجها حل شروط البرومو. */
export interface PromoPlanPrices {
  code?: string | null;
  duration_days?: number | null;
  /** سعر القائمة list. */
  price_amount: number;
  promo_price_amount?: number | null;
  commission_amount?: number | null;
}

export interface ResolvedPromoTerms {
  planKey: PromoPlanKey | null;
  /** true لو الإعداد مخصص لهذا المدرس، وfalse للافتراضي العالمي. */
  customized: boolean;
  listAmount: number;
  discountKind: PromoValueKind;
  discountValue: number;
  discountAmount: number;
  /** السعر النهائي اللي الطالب يدفعه على أول دفعة: بين صفر والقائمة. */
  finalAmount: number;
  commissionKind: PromoValueKind;
  commissionValue: number;
  /** عمولة المدرس المستحقة: لا تتجاوز المدفوع فعليًا، والصفر مقصود. */
  commissionAmount: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** صلاحية إعداد قبل حفظه: نسبة 0–100 أو مبلغ غير سالب، وقيم منتهية. */
export function isValidPromoPlanSetting(setting: PromoPlanSetting): boolean {
  if (!PROMO_PLAN_KEYS.includes(setting.plan_key)) return false;
  const valid = (kind: PromoValueKind, value: number) =>
    Number.isFinite(value) &&
    (kind === "percent" ? value >= 0 && value <= 100 : kind === "amount" && value >= 0);
  return (
    valid(setting.discount_kind, setting.discount_value) &&
    valid(setting.commission_kind, setting.commission_value)
  );
}

/**
 * حل شروط برومو باقة لمدرس: إعداد مخصص إن وجد، وإلا الافتراضي
 * العالمي من billing_plans كما هو (سعر برومو ثابت وعمولة ثابتة).
 * خصم percent من سعر القائمة، وamount مبلغ يطرح منه، والنهائي
 * لا يقل عن صفر ولا يتجاوز القائمة. عمولة percent من المدفوع
 * فعليًا (النهائي)، وamount ثابت، ولا تتجاوز المدفوع أبدًا.
 * صفر الخصم أو العمولة في إعداد مخصص مقصود ويُحترم بلا fallback.
 */
export function resolvePromoTerms(
  plan: PromoPlanPrices,
  setting?: PromoPlanSetting | null
): ResolvedPromoTerms {
  const planKey = planKeyForPlan(plan.code, plan.duration_days);
  const listAmount = round2(clamp(Number(plan.price_amount) || 0, 0, Number.MAX_SAFE_INTEGER));
  if (setting && planKey && setting.plan_key === planKey) {
    const discountValue = setting.discount_kind === "percent"
      ? clamp(Number(setting.discount_value) || 0, 0, 100)
      : clamp(Number(setting.discount_value) || 0, 0, Number.MAX_SAFE_INTEGER);
    const discountAmount = setting.discount_kind === "percent"
      ? round2((listAmount * discountValue) / 100)
      : round2(Math.min(discountValue, listAmount));
    const finalAmount = round2(clamp(listAmount - discountAmount, 0, listAmount));
    const commissionValue = setting.commission_kind === "percent"
      ? clamp(Number(setting.commission_value) || 0, 0, 100)
      : clamp(Number(setting.commission_value) || 0, 0, Number.MAX_SAFE_INTEGER);
    const commissionAmount = setting.commission_kind === "percent"
      ? round2((finalAmount * commissionValue) / 100)
      : round2(Math.min(commissionValue, finalAmount));
    return {
      planKey,
      customized: true,
      listAmount,
      discountKind: setting.discount_kind,
      discountValue,
      discountAmount: round2(listAmount - finalAmount),
      finalAmount,
      commissionKind: setting.commission_kind,
      commissionValue,
      commissionAmount: round2(clamp(commissionAmount, 0, finalAmount)),
    };
  }
  const finalAmount = plan.promo_price_amount != null
    ? round2(clamp(Number(plan.promo_price_amount) || 0, 0, listAmount))
    : listAmount;
  const commissionAmount = plan.commission_amount != null
    ? round2(clamp(Number(plan.commission_amount) || 0, 0, finalAmount))
    : fixedCommissionForPlan(plan.code, plan.duration_days);
  return {
    planKey,
    customized: false,
    listAmount,
    discountKind: "amount",
    discountValue: round2(listAmount - finalAmount),
    discountAmount: round2(listAmount - finalAmount),
    finalAmount,
    commissionKind: "amount",
    commissionValue: round2(clamp(commissionAmount, 0, finalAmount)),
    commissionAmount: round2(clamp(commissionAmount, 0, finalAmount)),
  };
}

/** لقطة شروط البرومو كما تتخزن على الفاتورة وقت إنشائها ولا تتغير بعدها. */
export interface PromoTermsSnapshot {
  promo_discount_kind: PromoValueKind;
  promo_discount_value: number;
  commission_kind: PromoValueKind;
  commission_value: number;
  commission_amount: number;
}

export function snapshotPromoTerms(terms: ResolvedPromoTerms): PromoTermsSnapshot {
  return {
    promo_discount_kind: terms.discountKind,
    promo_discount_value: terms.discountValue,
    commission_kind: terms.commissionKind,
    commission_value: terms.commissionValue,
    commission_amount: terms.commissionAmount,
  };
}

/**
 * عمولة فاتورة من لقطتها: صفر صريح مقصود ويرجع صفرًا بلا fallback
 * للافتراضي، وغياب اللقطة (فاتورة قديمة) يرجع null ليقرر المستدعي.
 */
export function commissionFromSnapshot(invoice: {
  commission_amount?: number | null;
}): number | null {
  if (invoice.commission_amount == null) return null;
  return round2(clamp(Number(invoice.commission_amount) || 0, 0, Number.MAX_SAFE_INTEGER));
}

export type PromoCodeUnusableReason =
  | "inactive" | "not_started" | "expired" | "usage_limit_reached";

export type PromoCodeUsability =
  | { usable: true }
  | { usable: false; reason: PromoCodeUnusableReason };

/**
 * قابلية استخدام كود مدرس الآن: تفعيله وتواريخه وحد استخدامه.
 * usageCount = فواتير برومو هذا المدرس المدفوعة والمعلّقة معًا.
 */
export function promoCodeUsability(
  code: {
    is_active: boolean;
    valid_from?: string | null;
    valid_until?: string | null;
    usage_limit?: number | null;
  },
  usageCount: number,
  now: Date = new Date()
): PromoCodeUsability {
  if (!code.is_active) return { usable: false, reason: "inactive" };
  const from = code.valid_from ? Date.parse(code.valid_from) : NaN;
  if (Number.isFinite(from) && from > now.getTime()) {
    return { usable: false, reason: "not_started" };
  }
  const until = code.valid_until ? Date.parse(code.valid_until) : NaN;
  if (Number.isFinite(until) && until <= now.getTime()) {
    return { usable: false, reason: "expired" };
  }
  if (code.usage_limit != null && usageCount >= code.usage_limit) {
    return { usable: false, reason: "usage_limit_reached" };
  }
  return { usable: true };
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

/** شروط برومو مدرس الفعلية لباقة، للعرض عليه وعلى المالك. */
export interface TeacherPromoTermView {
  plan_key: PromoPlanKey;
  customized: boolean;
  list_amount: number;
  final_amount: number;
  discount_kind: PromoValueKind;
  discount_value: number;
  commission_kind: PromoValueKind;
  commission_value: number;
  commission_amount: number;
}
