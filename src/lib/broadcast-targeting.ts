/**
 * استهداف إعلانات المالك (broadcasts) — منطق نقي بلا قاعدة بيانات،
 * عشان يختبر لوحده (scripts/broadcast-delivery-selftest.ts).
 *
 * قبل الإصلاح ده كانت الإعلانات بتتحفظ وتتنشر في لوحة المالك بس،
 * ومفيش أي قارئ لها عند الطالب أو المدرس: النشر ما كانش بيوصل لحد.
 * القارئ دلوقتي في notifications.ts، والمطابقة هنا fail-closed:
 * أي نطاق مستهدف محتاج قيمة مطابقة فعلية في ملف المستلم،
 * والبيانات الناقصة معناها «مش مستهدف» مش «يوصل للكل».
 */

export type BroadcastAudienceScope =
  | "all"
  | "students"
  | "teachers"
  | "plan"
  | "system"
  | "grade"
  | "track";

export interface BroadcastRow {
  id: string;
  title: string;
  body: string;
  audience_scope: string;
  plan_id: string | null;
  audience_system_id: string | null;
  audience_grade_id: string | null;
  audience_track_id: string | null;
  delivery_channel: string;
  status: string;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
}

export interface StudentAudienceProfile {
  systemId: string | null;
  gradeId: string | null;
  trackId: string | null;
}

/** ساري دلوقتي ومنشور وقناته داخل المنصة (واتساب لوحده مش إرسال تلقائي). */
export function isLiveDashboardBroadcast(row: BroadcastRow, now = new Date()): boolean {
  if (row.status !== "published") return false;
  if (row.delivery_channel !== "dashboard" && row.delivery_channel !== "both") return false;
  const starts = Date.parse(row.starts_at);
  if (!Number.isFinite(starts) || starts > now.getTime()) return false;
  if (row.ends_at) {
    const ends = Date.parse(row.ends_at);
    if (!Number.isFinite(ends) || ends <= now.getTime()) return false;
  }
  return true;
}

/**
 * الطالب يستلم: الكل، الطلاب فقط، أو نظام/صف/شعبة مطابقة لملفه الدراسي.
 * نطاقا «المدرسون» و«خطة» (خطة اشتراك المدرس) لا يصلان للطالب أبدًا.
 */
export function broadcastMatchesStudent(
  row: BroadcastRow,
  profile: StudentAudienceProfile | null
): boolean {
  switch (row.audience_scope as BroadcastAudienceScope) {
    case "all":
    case "students":
      return true;
    case "system":
      return Boolean(row.audience_system_id) && profile?.systemId === row.audience_system_id;
    case "grade":
      return Boolean(row.audience_grade_id) && profile?.gradeId === row.audience_grade_id;
    case "track":
      return Boolean(row.audience_track_id) && profile?.trackId === row.audience_track_id;
    default:
      return false;
  }
}

/**
 * المدرس يستلم: الكل، المدرسون فقط، أو خطة اشتراكه الحالية.
 * نطاقات الطلاب/النظام/الصف/الشعبة لا تصل للمدرس.
 */
export function broadcastMatchesTeacher(row: BroadcastRow, planIds: readonly string[]): boolean {
  switch (row.audience_scope as BroadcastAudienceScope) {
    case "all":
    case "teachers":
      return true;
    case "plan":
      return Boolean(row.plan_id) && planIds.includes(row.plan_id as string);
    default:
      return false;
  }
}
