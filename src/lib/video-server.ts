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

export interface LectureGateMissing {
  kind: "homework" | "exam";
  assessmentId: string;
  title: string;
}
export interface LectureGate {
  locked: boolean;
  previousLectureId: string | null;
  previousLectureTitle: string | null;
  required: LectureGateMissing[];
  missing: LectureGateMissing[];
}

/**
 * قفل ترتيب المحاضرات داخل الكورس: المحاضرة التالية لا تُفتح إلا بعد
 * تسليم واجب وامتحان المحاضرة السابقة المنشورين. لو موجود واحد فقط
 * يُشترط الموجود، ولو لا يوجد شيء فلا قفل. التسليم submitted/approved.
 */
export async function lectureGate(
  lecture: {
    id: string;
    teacher_id: string;
    group_id: string;
    course_id?: string | null;
    sort_order?: number | null;
    created_at?: string | null;
  },
  rosterStudentId: string,
  portalUserId: string,
  admin: Admin = createAdminClient()
): Promise<LectureGate> {
  const empty: LectureGate = {
    locked: false,
    previousLectureId: null,
    previousLectureTitle: null,
    required: [],
    missing: [],
  };
  let query = admin
    .from("video_lectures")
    .select("id, title, course_id, sort_order, created_at, homework_assessment_id, exam_assessment_id")
    .eq("teacher_id", lecture.teacher_id)
    .eq("group_id", lecture.group_id)
    .eq("status", "published")
    .gt("expires_at", new Date().toISOString())
    .neq("id", lecture.id);
  query = lecture.course_id ? query.eq("course_id", lecture.course_id) : query.is("course_id", null);
  const { data: siblings } = await query.limit(500);
  const currentOrder = Number(lecture.sort_order ?? 0);
  const currentCreated = lecture.created_at ? Date.parse(lecture.created_at) : Number.MAX_SAFE_INTEGER;
  const previous = (siblings ?? [])
    .filter((row: any) => {
      const order = Number(row.sort_order ?? 0);
      if (order !== currentOrder) return order < currentOrder;
      return Date.parse(row.created_at) < currentCreated;
    })
    .sort((a: any, b: any) =>
      Number(b.sort_order ?? 0) - Number(a.sort_order ?? 0) ||
      Date.parse(b.created_at) - Date.parse(a.created_at)
    )[0];
  if (!previous) return empty;

  const wanted = [
    previous.homework_assessment_id
      ? { kind: "homework" as const, assessmentId: previous.homework_assessment_id as string }
      : null,
    previous.exam_assessment_id
      ? { kind: "exam" as const, assessmentId: previous.exam_assessment_id as string }
      : null,
  ].filter(Boolean) as { kind: "homework" | "exam"; assessmentId: string }[];
  if (!wanted.length) {
    return { ...empty, previousLectureId: previous.id, previousLectureTitle: previous.title };
  }
  const { data: assessments } = await admin
    .from("assessments")
    .select("id, title, published_at, archived_at")
    .in("id", wanted.map((row) => row.assessmentId));
  const required = wanted.flatMap((row) => {
    const assessment = (assessments ?? []).find((item: any) => item.id === row.assessmentId);
    if (!assessment?.published_at || assessment.archived_at) return [];
    return [{ ...row, title: assessment.title as string }];
  });
  if (!required.length) {
    return { ...empty, previousLectureId: previous.id, previousLectureTitle: previous.title };
  }
  const { data: attempts } = await admin
    .from("assessment_attempts")
    .select("assessment_id, status, roster_student_id, student_id")
    .in("assessment_id", required.map((row) => row.assessmentId))
    .in("status", ["submitted", "approved"]);
  const submitted = new Set(
    (attempts ?? [])
      .filter((row: any) => row.roster_student_id === rosterStudentId || row.student_id === portalUserId)
      .map((row: any) => row.assessment_id as string)
  );
  const missing = required.filter((row) => !submitted.has(row.assessmentId));
  return {
    locked: missing.length > 0,
    previousLectureId: previous.id,
    previousLectureTitle: previous.title,
    required,
    missing,
  };
}

export function lectureGateError(gate: LectureGate): string {
  const names = gate.missing.map((row) => row.kind === "homework" ? "واجب" : "امتحان").join(" و");
  return `المحاضرة دي مقفولة لحد ما تسلّم ${names} المحاضرة اللي قبلها${gate.previousLectureTitle ? ` «${gate.previousLectureTitle}»` : ""}.`;
}
