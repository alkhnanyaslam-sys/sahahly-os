import { createAdminClient } from "@/lib/supabase/server";
import {
  STUDENT_PLAN_LABELS,
  normalizeStudentPlan,
  resolveStudentPlan,
  studentLimitsFor,
  type LatestSubscription,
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
      if (!error) {
        plan = resolveStudentPlan(data?.plan ?? null, (sub as LatestSubscription | null) ?? null);
      }
    } catch {
      // تجاهل: الباقة الحالية تفضل شغالة
    }
  }

  return { plan, label: STUDENT_PLAN_LABELS[plan], limits: studentLimitsFor(plan) };
}

/**
 * معرفات الأخطاء اللي جدول مراجعة الطالب نشط لها حسب باقته:
 * المجانية آخر 10 أخطاء (الأحدث بـlast_wrong_at) زي وعد بطاقة الأسعار،
 * والمدفوعة كل الأخطاء (null = بلا تقييد). البيانات نفسها ما بتتمسحش،
 * فالترقية بترجع تفتح كل الأخطاء القديمة.
 */
export async function visibleMistakeIds(
  userId: string,
  plan: StudentPlanContext
): Promise<string[] | null> {
  const cap = plan.limits.mistakesVisible;
  if (cap === null) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_mistakes")
    .select("id")
    .eq("user_id", userId)
    .order("last_wrong_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(cap)
    .abortSignal(AbortSignal.timeout(5000));
  if (error) return null;
  return ((data ?? []) as { id: string }[]).map((row) => row.id);
}
