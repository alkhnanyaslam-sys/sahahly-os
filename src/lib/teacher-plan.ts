import { createAdminClient } from "@/lib/supabase/server";
import {
  limitsFor,
  normalizePlan,
  resolveTeacherPlan,
  type LatestSubscription,
  type PlanLimits,
  type TeacherPlanId,
} from "@/lib/plan-limits";

/**
 * باقة المدرس الفعلية وحدودها.
 *
 * عمود teachers.plan بيتحط وقت اعتماد الدفع ومفيش مهمة مجدولة بتصفّره
 * عند الانتهاء، فقراءته لوحده كانت بتخلي حدود pro/center شغالة للأبد
 * بعد ما الاشتراك يخلص. هنا بنقرا آخر اشتراك فوترة: لو الباقة المدفوعة
 * خلصت، الحدود ترجع لحدود البداية (المجانية الدائمة) والبيانات زي ما
 * هي. باقة حطها المالك يدويًا من غير اشتراك فوترة ما بتتلمسش، وأي فشل
 * قراءة بيخلي الباقة زي ما هي (فشل مفتوح، ما نقفلش مدرس مدفوع بالغلط).
 */
export interface TeacherPlanContext {
  plan: TeacherPlanId;
  limits: PlanLimits;
}

export async function teacherPlanFor(
  teacherId: string,
  storedPlan?: string | null
): Promise<TeacherPlanContext> {
  const admin = createAdminClient();
  let stored = storedPlan;
  if (stored === undefined) {
    const { data } = await admin
      .from("teachers")
      .select("plan")
      .eq("id", teacherId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle<{ plan: string | null }>();
    stored = data?.plan ?? null;
  }

  let plan = normalizePlan(stored);
  if (plan !== "starter") {
    try {
      // eslint-disable-next-line
      const { data: sub, error } = await (admin.from("billing_subscriptions") as any)
        .select("plan_code, status, ends_at")
        .eq("audience", "teacher")
        .eq("subject_id", teacherId)
        .order("created_at", { ascending: false })
        .limit(1)
        .abortSignal(AbortSignal.timeout(5000))
        .maybeSingle();
      if (!error) {
        plan = resolveTeacherPlan(stored, (sub as LatestSubscription | null) ?? null);
      }
    } catch {
      // تجاهل: الباقة الحالية تفضل شغالة
    }
  }

  return { plan, limits: limitsFor(plan) };
}
