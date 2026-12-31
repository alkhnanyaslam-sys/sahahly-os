import { createAdminClient } from "@/lib/supabase/server";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { hashValue } from "@/lib/video-provider";
import { FALLBACK_VIDEO_PRICING } from "@/lib/pricing";

/**
 * منطق قسم الفيديو الخادمي: إعدادات وأسعار، اشتراك الإضافة بالاتفاق،
 * مقاعد، استحقاق مشاهدة، تدقيق. كل الوصول من هنا أو من API بحراس
 * ملكية؛ الجداول RLS بلا سياسات عامة فمفيش وصول مباشر من العميل.
 */

// eslint-disable-next-line
export type Admin = any;

export interface VideoSettings {
  base_price: number;
  list_price: number;
  launch_offer: boolean;
  included_seats: number;
  extra_seat_price: number;
  reactivation_price: number;
  teacher_reactivation_share_pct: number;
  views_per_lecture: number;
  retention_days: number;
  max_devices: number;
  max_height: number;
  max_duration_minutes: number;
  target_video_kbps: number;
  target_audio_kbps: number;
}

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  base_price: FALLBACK_VIDEO_PRICING.basePrice,
  list_price: FALLBACK_VIDEO_PRICING.listPrice,
  launch_offer: FALLBACK_VIDEO_PRICING.launchOffer,
  included_seats: FALLBACK_VIDEO_PRICING.includedSeats,
  extra_seat_price: FALLBACK_VIDEO_PRICING.seatPrice,
  reactivation_price: FALLBACK_VIDEO_PRICING.reactivationPrice,
  teacher_reactivation_share_pct: 0,
  views_per_lecture: 2,
  retention_days: 30,
  max_devices: 2,
  max_height: 720,
  max_duration_minutes: 120,
  target_video_kbps: 1600,
  target_audio_kbps: 96,
};

export async function videoSettings(admin: Admin = createAdminClient()): Promise<VideoSettings> {
  const { data } = await admin
    .from("video_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return DEFAULT_VIDEO_SETTINGS;
  return { ...DEFAULT_VIDEO_SETTINGS, ...(data as Partial<VideoSettings>) };
}

export interface VideoSubscription {
  id: string;
  teacher_id: string;
  status: string;
  agreed_videos_per_month: number;
  agreed_seats: number;
  base_price: number;
  starts_at: string | null;
  ends_at: string | null;
  note: string | null;
  created_at: string;
}

export async function openSubscription(
  teacherId: string,
  admin: Admin = createAdminClient()
): Promise<VideoSubscription | null> {
  const { data } = await admin
    .from("video_addon_subscriptions")
    .select("*")
    .eq("teacher_id", teacherId)
    .in("status", ["pending", "active", "suspended"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as VideoSubscription | null) ?? null;
}

export function subscriptionLive(sub: VideoSubscription | null): boolean {
  if (!sub || sub.status !== "active") return false;
  if (sub.ends_at && new Date(sub.ends_at).getTime() <= Date.now()) return false;
  return true;
}

/** القسم للاحترافية فقط: pro أو center، والمالك يقدر يتجاوز أي شيء. */
export async function teacherIsPro(teacherId: string): Promise<boolean> {
  const { plan } = await teacherPlanFor(teacherId);
  return plan === "pro" || plan === "center";
}

export async function auditVideo(
  actorType: "owner" | "teacher" | "student" | "system",
  actorId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
  admin: Admin = createAdminClient()
): Promise<void> {
  try {
    await admin.from("video_audit_events").insert({
      actor_type: actorType,
      actor_id: actorId,
      action,
      entity,
      entity_id: entityId,
      details,
    });
  } catch {
    // التدقيق ما يكسرش العملية الأساسية.
  }
}

/** إشعار داخلي لطلاب مجموعة المحاضرة فقط + Push لمن فعّله. */
export async function notifyLectureGroup(
  teacherId: string,
  groupId: string,
  title: string,
  body: string,
  admin: Admin = createAdminClient()
): Promise<void> {
  const [{ data: teacher }, { data: group }] = await Promise.all([
    admin.from("teachers").select("name, subject").eq("id", teacherId).maybeSingle(),
    admin.from("groups").select("name").eq("id", groupId).maybeSingle(),
  ]);
  const { teacherNotificationTitle } = await import("@/lib/notification-copy");
  const displayTitle = teacherNotificationTitle({
    teacherName: teacher?.name,
    subject: teacher?.subject,
    groupName: group?.name,
    kind: "video",
    headline: title === "محاضرة فيديو جديدة" ? null : title,
  });
  const { data } = await (admin as any)
    .from("notifications")
    .insert({ teacher_id: teacherId, title: displayTitle, body, audience: "group", group_id: groupId, kind: "video_published", action_url: "/student/video", dedupe_key: `video-published:${groupId}:${title}` })
    .select("id")
    .single();
  try {
    const { sendPushToUsers, studentPortalIdsForTeacher } = await import("@/lib/web-push");
    const userIds = await studentPortalIdsForTeacher(teacherId, groupId);
    await sendPushToUsers(
      userIds,
      "announcement",
      { title: displayTitle, body: body.slice(0, 180), url: "/student/video", tag: `video-${data?.id ?? groupId}` },
      `video-lecture:${data?.id ?? groupId}`
    );
  } catch {
    // الإشعار الداخلي وصل؛ الـPush اختياري.
  }
}

export interface RosterStudent {
  id: string;
  name: string;
  student_code: string;
  group_id: string | null;
  portal_user_id: string | null;
  is_active: boolean;
}

export async function rostersForPortalUser(
  portalUserId: string,
  admin: Admin = createAdminClient()
): Promise<(RosterStudent & { teacher_id: string })[]> {
  const { data } = await admin.from("students")
    .select("id, name, student_code, group_id, portal_user_id, is_active, teacher_id")
    .eq("portal_user_id", portalUserId).eq("is_active", true).limit(100);
  return (data ?? []) as (RosterStudent & { teacher_id: string })[];
}
export async function rosterForPortalUser(
  portalUserId: string,
  admin: Admin = createAdminClient()
): Promise<RosterStudent | null> {
  return (await rostersForPortalUser(portalUserId, admin))[0] ?? null;
}

export async function ensureEntitlement(
  lecture: { id: string; teacher_id: string },
  student: RosterStudent,
  viewsPerLecture: number,
  admin: Admin = createAdminClient()
) {
  const { data: existing } = await admin
    .from("video_view_entitlements")
    .select("*")
    .eq("lecture_id", lecture.id)
    .eq("student_id", student.id)
    .maybeSingle();
  if (existing) return existing;
  const { data } = await admin
    .from("video_view_entitlements")
    .insert({
      lecture_id: lecture.id,
      teacher_id: lecture.teacher_id,
      student_id: student.id,
      portal_user_id: student.portal_user_id,
      views_total: viewsPerLecture,
      views_used: 0,
    })
    .select("*")
    .single();
  return data;
}

export function deviceHashFrom(request: Request, clientDeviceId: string): string {
  const ua = request.headers.get("user-agent") ?? "";
  return hashValue(`${clientDeviceId}|${ua.slice(0, 120)}`);
}

export function ipHashFrom(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded ? hashValue(forwarded) : null;
}

/** عدد فيديوهات الشهر الحالي المنشورة/الجاهزة مقابل الاتفاق. */
export async function videosThisMonth(
  teacherId: string,
  admin: Admin = createAdminClient()
): Promise<number> {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const { count } = await admin
    .from("video_lectures")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId)
    .gte("created_at", start.toISOString())
    .neq("status", "deleted");
  return count ?? 0;
}

export async function activeSeatCount(
  teacherId: string,
  admin: Admin = createAdminClient()
): Promise<number> {
  const { count } = await admin
    .from("video_seat_assignments")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId)
    .is("released_at", null);
  return count ?? 0;
}

export function mergeSegments(
  existing: unknown,
  start: number,
  end: number
): [number, number][] {
  const segments: [number, number][] = Array.isArray(existing)
    ? (existing as [number, number][]).filter(
        (s) => Array.isArray(s) && s.length === 2 && s[1] > s[0]
      )
    : [];
  if (end > start) segments.push([Math.max(0, start), end]);
  segments.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last && segment[0] <= last[1] + 1) last[1] = Math.max(last[1], segment[1]);
    else merged.push([...segment]);
  }
  return merged.slice(0, 500);
}

export function watchedFromSegments(segments: [number, number][]): number {
  return segments.reduce((sum, [s, e]) => sum + Math.max(0, e - s), 0);
}

/** تقسيم فلوس إعادة التفعيل: الأصل كله للمالك، ونسبة المدرس اختيارية يحددها المالك. */
export function reactivationSplit(price: number, teacherSharePct: number) {
  const pct = Math.max(0, Math.min(100, Number(teacherSharePct) || 0));
  const teacherCommission = Math.round(price * pct) / 100;
  return {
    teacherSharePct: pct,
    teacherCommission,
    ownerAmount: Math.round((price - teacherCommission) * 100) / 100,
  };
}
