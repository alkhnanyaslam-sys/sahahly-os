/**
 * الباقة المجانية الدائمة — قرار إسلام 25 ديسمبر 2026:
 * «المجانيه دايما بحددوها بس تتفعل مره واحده بس لكل حساب سواء طالب او مدرس
 * وبعدها متبقاش ظاهره».
 *
 * التفعيل بيحصل مرة واحدة عند إنشاء الحساب، وبعدها المجانية شغالة على طول
 * بحدودها اليومية/الشهرية، وما بتظهرش تاني كخيار تفعيل أو شراء للحساب.
 * مفيش قفل بعد 7 أيام لا على المجانية ولا على المدفوع، ولو الباقة المدفوعة
 * خلصت الحساب بيرجع لحدود المجانية الدائمة بدل القفل الكامل.
 *
 * تتبع التفعيل من الحقول القائمة من غير أي عمود جديد:
 * - طالب: وجود حسابه نفسه = المجانية اتفعلت (student_profiles.plan
 *   الافتراضي "free"، وبعد الترقية بيرجع "free" عند انتهاء المدفوع).
 * - مدرس: subscription_status = "trial" عند التسجيل هو علامة تفعيل
 *   المجانية مرة واحدة، وtrial_ends_at بقى تاريخيًا فقط ولا يقفل شيئًا.
 */

export const FREE_PLAN_PERMANENT = true;

/** هل المجانية اتفعلت قبل كده لحساب طالب؟ أي حساب طالب قائم = اتفعلت عند إنشائه. */
export function studentFreeActivated(hasStudentAccount: boolean): boolean {
  return hasStudentAccount;
}

/** هل المجانية اتفعلت قبل كده لحساب مدرس؟ حالة trial عند التسجيل هي العلامة. */
export function teacherFreeActivated(input: {
  subscriptionStatus?: string | null;
  trialEndsAt?: string | Date | null;
  hasPaidHistory?: boolean;
}): boolean {
  return (
    input.subscriptionStatus === "trial" ||
    Boolean(input.trialEndsAt) ||
    input.hasPaidHistory === true
  );
}

/**
 * الباقات الظاهرة كخيار تفعيل/شراء داخل الحساب: المجانية بتختفي بعد
 * تفعيلها مرة واحدة، والمدفوعة بس هي اللي تفضل ظاهرة.
 */
export function visibleActivationPlans<T extends { code: string; price_amount: number }>(
  plans: T[],
  freeActivated: boolean
): T[] {
  if (!freeActivated) return plans;
  return plans.filter((plan) => plan.code !== "free" && plan.price_amount > 0);
}

/** طلب تفعيل مجانية تانية مرفوض خادميًا حتى لو الواجهة اتجاوزت. */
export function freeReactivationRejection(plan: {
  code: string;
  price_amount: number;
}): string | null {
  if (plan.code === "free" || plan.price_amount === 0) {
    return "الباقة المجانية دائمة واتفعّلت مرة واحدة لحسابك، فمش محتاجة تفعيل تاني. حدودها شغالة على طول، ولو محتاج طاقة أكبر اختار باقة مدفوعة.";
  }
  return null;
}

/**
 * وصول المدرس بعد القرار: لا قفل تجربة ولا قراءة فقط بسبب انتهاء مدفوع.
 * الموقوف من الإدارة بس هو اللي بيتمنع، وغير كده المجانية الدائمة شغالة.
 */
export function teacherFreeAccess(input: {
  isSuspended?: boolean | null;
  entitlementStatus?: string | null;
}): { blocked: boolean; trialEnded: boolean; readOnly: boolean } {
  const blocked = input.isSuspended === true || input.entitlementStatus === "stopped";
  return { blocked, trialEnded: false, readOnly: false };
}

/** جملة الحالة كما يقرأها المستخدم. */
export const FREE_PLAN_SENTENCE =
  "باقتك المجانية دائمة بحدودها اليومية والشهرية، واتفعّلت مرة واحدة لحسابك فمش هتظهر تاني كخيار تفعيل.";
