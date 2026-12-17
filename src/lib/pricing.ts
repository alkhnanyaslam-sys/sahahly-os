/**
 * أسعار الاشتراك في مكان واحد.
 *
 * المنصة هي اللي بتحصّل من المدرس ومن الطالب، والاتفاق بيتم على واتساب فقط:
 * مفيش بوابة دفع على الموقع ومفيش سحب تلقائي.
 *
 * العرض التمهيدي شغال أسبوع واحد بعد ما تجربة المستخدم تخلص، وبعده السعر الأصلي.
 * يعني الخصم مربوط بتاريخ انتهاء تجربة كل حساب، مش بتاريخ واحد للمنصة.
 */
export const PRICING = {
  teacher: { monthly: 2000, promo: 1000, label: "المدرس" },
  student: { monthly: 200, promo: 100, label: "الطالب" },
  promoDays: 7,
} as const;

export type PayerKind = keyof Pick<typeof PRICING, "teacher" | "student">;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * السعر الحالي لحساب معيّن: العرض لو إحنا في الأسبوع اللي بعد نهاية تجربته،
 * والسعر الأصلي بعد كده أو قبل ما التجربة تخلص.
 */
export function currentPrice(
  kind: PayerKind,
  trialEndsAt: string | Date | null | undefined,
  now: Date = new Date()
): { amount: number; isPromo: boolean; promoEndsAt: Date | null } {
  const plan = PRICING[kind];
  if (!trialEndsAt) return { amount: plan.monthly, isPromo: false, promoEndsAt: null };

  const trialEnd = new Date(trialEndsAt);
  if (Number.isNaN(trialEnd.getTime())) return { amount: plan.monthly, isPromo: false, promoEndsAt: null };

  const promoEnd = new Date(trialEnd.getTime() + PRICING.promoDays * DAY_MS);
  const inPromo = now.getTime() >= trialEnd.getTime() && now.getTime() < promoEnd.getTime();

  return {
    amount: inPromo ? plan.promo : plan.monthly,
    isPromo: inPromo,
    promoEndsAt: promoEnd,
  };
}

/** جملة السعر الجاهزة لرسالة واتساب أو لشاشة الاشتراك. */
export function priceSentence(kind: PayerKind, trialEndsAt?: string | Date | null): string {
  const plan = PRICING[kind];
  const price = currentPrice(kind, trialEndsAt);
  if (price.isPromo) {
    return `${plan.label}: ${plan.promo} جنيه في الشهر بدل ${plan.monthly} خلال العرض (خصم 50%).`;
  }
  return `${plan.label}: ${plan.monthly} جنيه في الشهر، والعرض ${plan.promo} لمدة أسبوع بعد نهاية التجربة.`;
}
