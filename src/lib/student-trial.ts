import { entryPrice, priceSentence } from "@/lib/pricing";

/**
 * تجربة الطالب: أسبوع كامل مجاني من تاريخ إنشاء الحساب، وبعدها يحتاج اشتراكًا.
 *
 * القاعدة واحدة ومكتوبة هنا فقط: سبعة أيام، ثم حالة «منتهية» تُعلن للمستخدم
 * بوضوح مع طريق الدفع، ولا تُقفل عليه الصفحات في صمت.
 */
export const TRIAL_DAYS = 7;

/**
 * سعر اشتراك الطالب الشهري: بيقرا من باقات الطالب في pricing.ts،
 * فمفيش رقم مكتوب هنا لوحده.
 */
export const SUBSCRIPTION_PRICE_EGP: number | null = entryPrice("student");

/** جملة السعر كما تظهر للطالب: الباقات كلها، مش رقم واحد. */
export function subscriptionPriceSentence(): string {
  return priceSentence("student");
}

export interface TrialState {
  daysLeft: number;
  hoursLeft: number;
  expired: boolean;
  endsAt: Date;
}

export function trialState(createdAt: string | Date, now: Date = new Date()): TrialState {
  const start = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const endsAt = new Date(start.getTime() + TRIAL_DAYS * 86_400_000);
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
