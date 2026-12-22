import { entryPrice, priceSentence } from "@/lib/pricing";

/**
 * تجربة الطالب: أيام مجانية من تاريخ إنشاء الحساب، وبعدها يحتاج اشتراكًا
 * بيتم تفعيله عبر واتساب (مفيش بوابة دفع).
 *
 * عدد الأيام من إعدادات المنصة (default_trial_days) وبيتمرر هنا من
 * السيرفر؛ الافتراضي 7 أيام وهو سلوك المنصة قبل توصيل الإعدادات.
 */
export const TRIAL_DAYS = 7;

/**
 * سعر اشتراك الطالب الشهري: بيقرا من باقات الطالب في pricing.ts،
 * فمفيش رقم مكتوب هنا لوحده.
 */
export const SUBSCRIPTION_PRICE_EGP: number | null = entryPrice("student");

/** جملة السعر كما تظهر للطالب: الباقات كلها، مش رقم واحد. */
export function subscriptionPriceSentence(currency = "EGP"): string {
  return priceSentence("student", null, currency);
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
  const endsAt = new Date(start.getTime() + safeDays * 86_400_000);
  const msLeft = endsAt.getTime() - now.getTime();
  const expired = msLeft <= 0;
  const daysLeft = expired ? 0 : Math.floor(msLeft / 86_400_000);
  const hoursLeft = expired ? 0 : Math.floor((msLeft % 86_400_000) / 3_600_000);
  return { daysLeft, hoursLeft, expired, endsAt };
}

/** جملة الحالة كما يقرأها الطالب. */
export function trialSentence(state: TrialState): string {
  if (state.expired) return "تجربتك المجانية خلصت. اشترك عشان تكمل.";
  if (state.daysLeft === 0) return `فاضل ${state.hoursLeft} ساعة في تجربتك المجانية`;
  if (state.daysLeft === 1) return "فاضل يوم واحد في تجربتك المجانية";
  if (state.daysLeft === 2) return "فاضل يومين في تجربتك المجانية";
  if (state.daysLeft <= 10) return `فاضل ${state.daysLeft} أيام في تجربتك المجانية`;
  return `فاضل ${state.daysLeft} يومًا في تجربتك المجانية`;
}
