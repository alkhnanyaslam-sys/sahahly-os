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
 * حد التصحيح الآلي في اليوم = عدد الطلاب في الباقة، وبلا حد للسنتر.
 *
 * يوم امتحان عادي معناه ورقة لكل طالب. أي رقم أقل من عدد الطلاب بيحوّل يوم
 * الامتحان نفسه لمراجعة يدوية، وده أسوأ وقت يفشل فيه المنتج. فالحد اليومي هنا
 * بيمنع دفعة غير طبيعية أو حلقة إعادة محاولة بس، والسعة الشهرية هي اللي بتحدد
 * كم يوم امتحان في الشهر.
 */
export function dailyGradingLimit(plan: string | null | undefined): number | null {
  return limitsFor(plan).maxActiveStudents;
}

/** نص عربي للحد، بيستخدم في رسالة الرفض وفي صفحة الأسعار. */
export function limitLabel(value: number | null, unit: string): string {
  return value === null ? `عدد ${unit} غير محدود` : `حتى ${value.toLocaleString("en-US")} ${unit}`;
}
