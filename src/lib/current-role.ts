import { createAdminClient, createClient } from "@/lib/supabase/server";
import { OWNER_EMAIL } from "@/lib/owner-email";
import type { UsageRole } from "@/lib/usage-analytics";

/**
 * هوية ودور المستخدم الحالي من الجلسة الموثقة خادميًا.
 * يُستخدم لمسارات الإشعارات/التحليلات المجمّعة فقط؛ لا يرجع أي بيانات
 * شخصية غير المعرّف والدور، ولا يقبل دورًا من العميل أبدًا.
 */
export async function currentUserRole(): Promise<{
  userId: string;
  role: UsageRole;
} | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    if (user.email?.toLowerCase() === OWNER_EMAIL) {
      return { userId: user.id, role: "owner" };
    }
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("student_profiles")
      .select("user_id")
      .eq("user_id", user.id)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (profile) return { userId: user.id, role: "student" };
    const { data: teacher } = await admin
      .from("teachers")
      .select("id")
      .eq("id", user.id)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (teacher) return { userId: user.id, role: "teacher" };
    // مساعد مدرس أو حساب بوابة طالب عند مدرس: يُعامل كمدرس/طالب حسب
    // وجوده في students.portal_user_id، وإلا لا اشتراك ولا عدّ.
    const { data: portal } = await admin
      .from("students")
      .select("id")
      .eq("portal_user_id", user.id)
      .limit(1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (portal) return { userId: user.id, role: "student" };
    return null;
  } catch {
    return null;
  }
}
