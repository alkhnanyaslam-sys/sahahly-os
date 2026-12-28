import type { SupabaseClient } from "@supabase/supabase-js";
import { teacherPlanFor } from "@/lib/teacher-plan";

/**
 * عدد الأوراق اللي استهلكها المدرس الشهر ده.
 *
 * رقم واحد بيتقرا من مكان واحد: لوحة المدرس ومسار التسليم بيستخدموا نفس الدالة،
 * فمستحيل رقم اللوحة يختلف عن الرقم اللي بيتفرض على الطالب.
 */
export function monthStartUtc(): string {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  return start.toISOString();
}

export async function teacherPapersThisMonth(
  admin: SupabaseClient,
  teacherId: string
): Promise<number> {
  const { count } = await admin
    .from("submissions")
    .select("id, assessments!inner(teacher_id)", { count: "exact", head: true })
    .eq("assessments.teacher_id", teacherId)
    .gte("submitted_at", monthStartUtc());
  return count ?? 0;
}

export interface TeacherQuota {
  used: number;
  limit: number | null;
  planLabel: string;
}

export async function teacherQuota(
  admin: SupabaseClient,
  teacherId: string,
  plan: string | null | undefined
): Promise<TeacherQuota> {
  // نفس الباقة الفعلية اللي الفرض بيقراها: مدفوع خلص = حدود البداية.
  const { plan: effectivePlan, limits } = await teacherPlanFor(teacherId, plan ?? null);
  const used = await teacherPapersThisMonth(admin, teacherId);
  const labels: Record<string, string> = {
    starter: "البداية",
    pro: "الاحتراف",
    center: "المؤسسات",
  };
  return {
    used,
    limit: limits.maxPapersPerMonth,
    planLabel: labels[effectivePlan] ?? "البداية",
  };
}
