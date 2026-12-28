import { FALLBACK_PRICING, entryPrice, priceSentenceFrom } from "@/lib/pricing";

/**
 * الباقة المجانية للطالب دائمة بحدودها (قرار إسلام 25 ديسمبر 2026):
 * تتفعل مرة واحدة عند إنشاء الحساب، ولا تنتهي بعد 7 أيام ولا غيرها.
 * trialDays بقى معاملًا تاريخيًا من الإعدادات ولا يقفل شيئًا.
 */
export const TRIAL_DAYS = 7;

/**
 * سعر اشتراك الطالب الشهري: بيقرا من باقات الطالب في pricing.ts،
 * فمفيش رقم مكتوب هنا لوحده.
 */
export const SUBSCRIPTION_PRICE_EGP: number | null = entryPrice("student");

/**
 * جملة السعر كما تظهر للطالب: الباقات كلها، مش رقم واحد.
 * دي نسخة fallback متزامنة بس؛ الشاشات الحية تستخدم livePriceSentence
 * من live-pricing.ts عشان سعر القاعدة هو اللي يظهر.
 */
export function subscriptionPriceSentence(currency = "EGP"): string {
  return priceSentenceFrom("student", FALLBACK_PRICING, currency);
}

export interface TrialState {
  daysLeft: number;
  hoursLeft: number;
  expired: boolean;
  endsAt: Date;
}

export function trialState(
  createdAt: string | Date,
  now: Date = new Date(),
  trialDays: number = TRIAL_DAYS
): TrialState {
  const start = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const safeDays =
    Number.isInteger(trialDays) && trialDays >= 0 && trialDays <= 90
      ? trialDays
      : TRIAL_DAYS;
  void start; void safeDays; void now;
  // المجانية دائمة: لا انتهاء مهما عدّى على إنشاء الحساب.
  return { daysLeft: Number.MAX_SAFE_INTEGER, hoursLeft: Number.MAX_SAFE_INTEGER, expired: false, endsAt: new Date(8640000000000000) };
}

/** جملة الحالة كما يقرأها الطالب. */
export function trialSentence(state: TrialState): string {
  void state;
  return "باقتك المجانية دائمة بحدودها اليومية والشهرية، واتفعّلت مرة واحدة لحسابك.";
}
