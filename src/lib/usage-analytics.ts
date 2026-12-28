import { createAdminClient } from "@/lib/supabase/server";

/**
 * تحليلات استخدام تحترم الخصوصية — عدّادات مجمّعة فقط.
 *
 * ما يُخزَّن: يوم (بتوقيت القاهرة) × حدث من قائمة مغلقة × دور، وعدد.
 * ما لا يُخزَّن أبدًا: معرّف مستخدم، بريد، IP، User-Agent، معرّف جهاز،
 * كوكيز تتبع، أو أي بصمة. لا خدمة خارجية ولا تتبع عبر المواقع.
 * العميل يبعت مرة واحدة لكل قسم في اليوم (sessionStorage عنده)،
 * والخادم يشتق الدور من الجلسة ولا يقبل أي بيانات حرة.
 */

export const USAGE_EVENTS = [
  "student_home",
  "student_bank",
  "student_quiz",
  "student_results",
  "student_homework",
  "student_lessons",
  "student_notifications",
  "teacher_home",
  "teacher_students",
  "teacher_grading",
  "teacher_assessments",
  "teacher_notifications",
  "owner_home",
  "owner_analytics",
] as const;

export type UsageEvent = (typeof USAGE_EVENTS)[number];
export type UsageRole = "student" | "teacher" | "owner";

export const USAGE_EVENT_LABELS: Record<UsageEvent, string> = {
  student_home: "طالب — الرئيسية",
  student_bank: "طالب — بنك الأسئلة",
  student_quiz: "طالب — اختبار",
  student_results: "طالب — النتائج",
  student_homework: "طالب — الواجبات",
  student_lessons: "طالب — الحصص",
  student_notifications: "طالب — الإشعارات",
  teacher_home: "مدرس — الرئيسية",
  teacher_students: "مدرس — الطلاب",
  teacher_grading: "مدرس — التصحيح",
  teacher_assessments: "مدرس — الواجبات",
  teacher_notifications: "مدرس — الإشعارات",
  owner_home: "مالك — الرئيسية",
  owner_analytics: "مالك — التحليلات",
};

export function isUsageEvent(value: unknown): value is UsageEvent {
  return typeof value === "string" && (USAGE_EVENTS as readonly string[]).includes(value);
}

/** الحدث لازم يكون من أقسام دور صاحبه: طالب ما يعدّش أقسام مدرس/مالك. */
export function usageEventMatchesRole(event: UsageEvent, role: UsageRole): boolean {
  return event.startsWith(`${role}_`);
}

/** زيادة عدّاد مجمّع؛ فشلها لا يؤثر على المستخدم أبدًا. */
export async function recordUsage(event: UsageEvent, role: UsageRole): Promise<void> {
  if (!usageEventMatchesRole(event, role)) return;
  try {
    const admin = createAdminClient();
    // eslint-disable-next-line
    await (admin as any)
      .rpc("increment_usage_daily", { p_event: event, p_role: role })
      .abortSignal(AbortSignal.timeout(3000));
  } catch {
    /* التحليلات أفضل جهد — لا تعطل أي صفحة */
  }
}

export interface UsageRow {
  day: string;
  event: string;
  role: string;
  cnt: number;
}

/** آخر أيام العدّادات المجمّعة للوحة المالك — استعلام خفيف على جدول صغير. */
export async function usageSummary(
  days = 14
): Promise<{ rows: UsageRow[]; error: boolean }> {
  try {
    const admin = createAdminClient();
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    // eslint-disable-next-line
    const { data, error } = await (admin as any)
      .from("usage_daily")
      .select("day, event, role, cnt")
      .gte("day", from)
      .order("day", { ascending: false })
      .limit(500)
      .abortSignal(AbortSignal.timeout(5000));
    if (error) return { rows: [], error: true };
    // قائمة مغلقة عند العرض كمان: أي صف حدثه/دوره بره القائمة
    // (بيانات قديمة أو ملوثة) ما يوصلش للوحة ولا يتعرض خام.
    const rows = ((data ?? []) as UsageRow[]).filter(
      (row) =>
        isUsageEvent(row.event) &&
        (row.role === "student" || row.role === "teacher" || row.role === "owner") &&
        usageEventMatchesRole(row.event, row.role)
    );
    return { rows, error: false };
  } catch {
    return { rows: [], error: true };
  }
}
