import { createAdminClient } from "@/lib/supabase/server";
import {
  STUDENT_PLAN_LABELS,
  normalizeStudentPlan,
  studentLimitsFor,
  type StudentLimits,
  type StudentPlanId,
} from "@/lib/plan-limits";

/**
 * باقة الطالب وحسابها.
 *
 * مفيش عمود باقة على حساب الطالب قبل كده، فالباقة بتتقرا من student_profiles.plan
 * والافتراضي "free". أي حساب جديد يبدأ مجاني، وده اللي بيحكم الحدود في كل شاشة.
 */
export interface StudentPlanContext {
  plan: StudentPlanId;
  label: string;
  limits: StudentLimits;
}

export async function studentPlanFor(userId: string): Promise<StudentPlanContext> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("student_profiles")
    .select("plan")
    .eq("user_id", userId)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{ plan: string | null }>();

  const plan = normalizeStudentPlan(data?.plan ?? null);
  return { plan, label: STUDENT_PLAN_LABELS[plan], limits: studentLimitsFor(plan) };
}
