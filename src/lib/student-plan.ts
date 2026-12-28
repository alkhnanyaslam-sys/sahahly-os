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

  let plan = normalizeStudentPlan(data?.plan ?? null);

  // باقة مدفوعة جت من اشتراك فوترة وخلصت مدته: بترجع مجانية تلقائيًا.
  // الباقة اللي المالك حطها يدويًا من غير اشتراك فوترة ما بتتلمسش.
  // أي فشل قراءة = الباقة زي ما هي (فشل مفتوح، ما نقفلش طالب مدفوع بالغلط).
  if (plan !== "free") {
    try {
      // eslint-disable-next-line
      const { data: sub, error } = await (admin.from("billing_subscriptions") as any)
        .select("plan_code, status, ends_at")
        .eq("audience", "student")
        .eq("subject_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .abortSignal(AbortSignal.timeout(5000))
        .maybeSingle();
      if (!error && sub && sub.plan_code === plan) {
        const ended =
          sub.status === "cancelled" ||
          sub.status === "suspended" ||
          sub.status === "expired" ||
          (sub.status === "active" && sub.ends_at && Date.parse(sub.ends_at) <= Date.now());
        if (ended) plan = "free";
      }
    } catch {
      // تجاهل: الباقة الحالية تفضل شغالة
    }
  }

  return { plan, label: STUDENT_PLAN_LABELS[plan], limits: studentLimitsFor(plan) };
}
