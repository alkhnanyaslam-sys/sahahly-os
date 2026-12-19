/**
 * حدود الباقات: مصدر واحد للأرقام.
 *
 * الصفحة الرئيسية بتكتب الحدود من هنا (plans.ts)، والسيرفر بيفرض نفس الأرقام
 * من هنا. يعني الرقم اللي المدرس بيقراه على صفحة الأسعار هو نفسه اللي بيتفرض
 * عليه في التطبيق، ومستحيل يختلفوا.
 *
 * لو الرقم اتغيّر، بيتغيّر في الصفحة وفي الفرض في نفس اللحظة.
 */

export type TeacherPlanId = "starter" | "pro" | "center";

export interface PlanLimits {
  /** أقصى عدد طلاب نشطين. null = مفتوح. */
  maxActiveStudents: number | null;
  /** أقصى عدد أوراق متصححة في الشهر. null = مفتوح (حسب الاتفاق). */
  maxPapersPerMonth: number | null;
  /** أقصى عدد مساعدين. null = مفتوح. */
  maxAssistants: number | null;
}

export const PLAN_LIMITS: Record<TeacherPlanId, PlanLimits> = {
  starter: { maxActiveStudents: 150, maxPapersPerMonth: 300, maxAssistants: 1 },
  pro: { maxActiveStudents: 600, maxPapersPerMonth: 1500, maxAssistants: null },
  center: { maxActiveStudents: null, maxPapersPerMonth: null, maxAssistants: null },
};

export function normalizePlan(raw: string | null | undefined): TeacherPlanId {
  if (raw === "pro" || raw === "center") return raw;
  return "starter";
}

export function limitsFor(plan: string | null | undefined): PlanLimits {
  return PLAN_LIMITS[normalizePlan(plan)];
}

/**
 * حد التصحيح الآلي في اليوم: عشر السعة الشهرية، وبلا حد للسنتر.
 *
 * الحد الشهري بيحمي الفاتورة على طول الشهر، والحد اليومي بيمنع دفعة واحدة
 * تحرق الشهر كله في يوم، أو تحرق ميزانية الموديل لو حصل خطأ في حلقة إعادة محاولة.
 * الرقم مش رقم جديد: مشتق من نفس السعة اللي على صفحة الأسعار.
 */
export function dailyGradingLimit(plan: string | null | undefined): number | null {
  const limits = limitsFor(plan);
  if (limits.maxPapersPerMonth === null) return null;
  return Math.max(1, Math.floor(limits.maxPapersPerMonth / 10));
}

/** نص عربي للحد، بيستخدم في رسالة الرفض وفي صفحة الأسعار. */
export function limitLabel(value: number | null, unit: string): string {
  return value === null ? `عدد ${unit} غير محدود` : `حتى ${value.toLocaleString("en-US")} ${unit}`;
}
