/**
 * فوترة المنصة — أنواع وحسابات نقية (من غير قاعدة بيانات) عشان تتختبر لوحدها.
 *
 * قرار المالك النهائي: لا بوابة دفع إطلاقًا. كل التفعيلات عن طريق واتساب
 * المنصة: المستخدم يختار خطة، الطلب بيتسجل في النظام، وبيفتح واتساب برسالة
 * جاهزة فيها بيانات الحساب والباقة ورقم الطلب. الدفع اليدوي بيتم بره الموقع
 * وبيتسجل بس لما المالك يؤكد الاستلام ويعتمد من لوحته — الاعتماد بس هو
 * اللي بيفعّل الاشتراك، ومفيش إيراد بيتسجل قبل التأكيد. الأسعار بتتقرا من billing_plans (يديرها المالك)
 * وبترجع لأسعار pricing.ts لو الجدول فاضي أو مش موجود لسه.
 * أكواد الباقات هي نفس أكواد الفرض الحالي في plan-limits.ts، فحدود كل باقة
 * ما بتتغيرش من الفوترة.
 */

import { STUDENT_TERM, STUDENT_TIERS, TEACHER_TIERS, type FoundingOffer } from "@/lib/pricing";

export type BillingAudience = "teacher" | "student";

export const BILLING_CODES: Record<BillingAudience, string[]> = {
  teacher: ["starter", "pro", "center"],
  student: ["free", "smart", "camp"],
};

export type InvoiceStatus = "pending" | "paid" | "rejected" | "cancelled";
export type SubscriptionStatus = "active" | "expired" | "cancelled" | "suspended";

export const PAYMENT_METHODS = [
  "whatsapp",
  "instapay",
  "vodafone_cash",
  "orange_cash",
  "etisalat_cash",
  "bank_transfer",
  "cash",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const METHOD_LABELS: Record<string, string> = {
  whatsapp: "تفعيل عبر واتساب",
  instapay: "InstaPay",
  vodafone_cash: "فودافون كاش",
  orange_cash: "أورانج كاش",
  etisalat_cash: "اتصالات كاش",
  bank_transfer: "تحويل بنكي",
  cash: "كاش",
  owner_grant: "منح من الإدارة",
  other: "طريقة تانية",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  pending: "بانتظار المراجعة",
  paid: "مدفوعة ومفعّلة",
  rejected: "مرفوضة",
  cancelled: "ملغية",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: "نشط",
  expired: "منتهٍ",
  cancelled: "ملغي",
  suspended: "موقوف",
};

export interface BillingPlan {
  id: string | null;
  audience: BillingAudience;
  code: string;
  name: string;
  description: string | null;
  /** سعر القائمة الحقيقي. */
  price_amount: number;
  launch_price_amount?: number | null;
  promo_price_amount?: number | null;
  commission_amount?: number | null;
  /** السعر الساري لهذا الحساب الآن من السيرفر، ونوعه. */
  effective_amount?: number;
  price_kind?: "list" | "launch" | "promo" | "founding_renewal";
  founding_offer?: FoundingOffer;
  founding_lock_until?: string | null;
  currency: string;
  duration_days: number;
  price_on_request: boolean;
  features: string[];
  is_active: boolean;
  is_public: boolean;
  sort_order: number;
}

export interface BillingSubscription {
  id: string;
  audience: BillingAudience;
  subject_id: string;
  plan_id: string | null;
  plan_code: string;
  status: SubscriptionStatus;
  starts_at: string;
  ends_at: string | null;
  source: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface BillingInvoice {
  id: string;
  invoice_number: string;
  subscription_id: string | null;
  audience: BillingAudience;
  subject_id: string;
  plan_id: string | null;
  plan_code: string;
  plan_name: string;
  duration_days: number;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  method: string;
  payer_reference: string | null;
  transfer_reference: string | null;
  note: string | null;
  proof_path: string | null;
  proof_mime: string | null;
  proof_uploaded_at: string | null;
  period_starts_at: string | null;
  period_ends_at: string | null;
  list_amount?: number | null;
  discount_amount?: number;
  price_kind?: string | null;
  founding_lock_until?: string | null;
  founding_claim?: boolean | null;
  commission_amount?: number | null;
  /** لقطة شروط برومو المدرس وقت إنشاء الفاتورة (هجرة 080). */
  promo_discount_kind?: string | null;
  promo_discount_value?: number | null;
  commission_kind?: string | null;
  commission_value?: number | null;
  promo_code?: string | null;
  referral_teacher_id?: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
}

/** بيانات استلام التحويل اللي المالك بيكتبها من لوحته. */
export interface PaymentDetails {
  instapay?: string;
  vodafone_cash?: string;
  orange_cash?: string;
  etisalat_cash?: string;
  bank_transfer?: string;
  instructions?: string;
}

export const PAYMENT_DETAIL_FIELDS: { key: keyof PaymentDetails; label: string }[] = [
  { key: "instapay", label: "InstaPay (اسم المستخدم أو الرقم)" },
  { key: "vodafone_cash", label: "فودافون كاش" },
  { key: "orange_cash", label: "أورانج كاش" },
  { key: "etisalat_cash", label: "اتصالات كاش" },
  { key: "bank_transfer", label: "تحويل بنكي (اسم البنك ورقم الحساب/IBAN)" },
  { key: "instructions", label: "تعليمات إضافية للمستخدم" },
];

export function hasPaymentDetails(details: PaymentDetails | null | undefined): boolean {
  if (!details) return false;
  return PAYMENT_DETAIL_FIELDS.some(
    (field) => field.key !== "instructions" && Boolean(details[field.key]?.trim())
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * فترة الاشتراك بعد اعتماد دفعة أو منح: بيمدّد من نهاية الاشتراك الساري
 * لو لسه شغال (تجديد مبكر ما بيضيّعش أيام مدفوعة)، أو من النهاردة لو منتهٍ.
 */
export function nextPeriod(
  currentEndsAt: string | Date | null | undefined,
  durationDays: number,
  now: Date = new Date()
): { startsAt: Date; endsAt: Date } {
  const current = currentEndsAt ? new Date(currentEndsAt) : null;
  const base =
    current && !Number.isNaN(current.getTime()) && current.getTime() > now.getTime()
      ? current
      : now;
  return { startsAt: base, endsAt: new Date(base.getTime() + durationDays * DAY_MS) };
}

/** حالة اشتراك معروضة: active بلا نهاية أو نهايته عدّت = منتهٍ فعليًا. */
export function effectiveSubscriptionStatus(
  sub: Pick<BillingSubscription, "status" | "ends_at"> | null,
  now: Date = new Date()
): SubscriptionStatus | "none" {
  if (!sub) return "none";
  if (sub.status === "active" && sub.ends_at) {
    const ends = new Date(sub.ends_at);
    if (!Number.isNaN(ends.getTime()) && ends.getTime() <= now.getTime()) return "expired";
  }
  return sub.status;
}

export function daysLeft(endsAt: string | null, now: Date = new Date()): number | null {
  if (!endsAt) return null;
  const ends = new Date(endsAt);
  if (Number.isNaN(ends.getTime())) return null;
  return Math.ceil((ends.getTime() - now.getTime()) / DAY_MS);
}

/** خطة قابلة للشراء من الموقع: شغالة، سعرها معروف، ومش مجانية. */
export function purchasable(plan: BillingPlan): boolean {
  return plan.is_active && !plan.price_on_request && plan.price_amount > 0;
}

export function durationLabel(days: number): string {
  if (days === 30) return "شهر";
  if (days === 90) return "3 شهور";
  if (days === 365) return "سنة";
  return `${days} يوم`;
}

export function planPriceLabel(plan: BillingPlan): string {
  if (plan.price_on_request) return "السعر بالاتفاق";
  if (plan.price_amount === 0) return "مجاناً";
  return `${plan.price_amount.toLocaleString("en-US")} جنيه / ${durationLabel(plan.duration_days)}`;
}

/**
 * خطط احتياطية من pricing.ts — بتتستخدم بس لو جدول billing_plans فاضي أو
 * الترحيل لسه ما اتطبقش، عشان الصفحات ما تقعش والأسعار تفضل الحقيقية
 * المعروضة أصلًا على الموقع. id بيكون null فطلب الدفع بيترفض لحد ما
 * الجدول يتبذر (السعر لازم ييجي من صف خطة حقيقي على السيرفر).
 */
export function fallbackPlans(audience: BillingAudience): BillingPlan[] {
  const tiers = audience === "teacher" ? TEACHER_TIERS : STUDENT_TIERS;
  const plans: BillingPlan[] = [];
  tiers.forEach((tier, index) => {
    plans.push({
      id: null,
      audience,
      code: tier.id,
      name: tier.name,
      description: null,
      price_amount: tier.monthly,
      launch_price_amount: tier.launch ?? null,
      promo_price_amount: tier.promo ?? null,
      commission_amount: tier.commission ?? null,
      currency: "EGP",
      duration_days: 30,
      price_on_request: tier.onRequest === true,
      features: [],
      is_active: true,
      is_public: true,
      sort_order: (index + 1) * 10,
    });
    if (audience === "student" && tier.id === STUDENT_TERM.planId) {
      plans.push({
        id: null, audience, code: tier.id, name: STUDENT_TERM.name,
        description: null, price_amount: STUDENT_TERM.price,
        launch_price_amount: STUDENT_TERM.launch, promo_price_amount: STUDENT_TERM.promo,
        commission_amount: STUDENT_TERM.commission, currency: "EGP",
        duration_days: STUDENT_TERM.days, price_on_request: false,
        features: [], is_active: true, is_public: true,
        sort_order: (index + 1) * 10 + 1,
      });
    }
    if (tier.yearly) {
      plans.push({
        id: null,
        audience,
        code: tier.id,
        name: `${tier.name} — سنوي`,
        description: null,
        price_amount: tier.yearly,
        currency: "EGP",
        duration_days: 365,
        price_on_request: false,
        features: [],
        is_active: true,
        is_public: true,
        sort_order: (index + 1) * 10 + 1,
      });
    }
  });
  return plans;
}

/** الإيراد الحقيقي: فواتير مدفوعة بمبلغ فعلي، منح الإدارة مستبعد. */
export function revenueOf(invoices: Pick<BillingInvoice, "status" | "amount" | "method">[]): number {
  return invoices
    .filter((invoice) => invoice.status === "paid" && invoice.method !== "owner_grant")
    .reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
}
