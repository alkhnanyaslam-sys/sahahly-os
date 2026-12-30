import { createAdminClient } from "@/lib/supabase/server";
import {
  broadcastMatchesStudent,
  broadcastMatchesTeacher,
  isLiveDashboardBroadcast,
  type BroadcastRow,
  type StudentAudienceProfile,
} from "@/lib/broadcast-targeting";

/**
 * إشعارات داخلية: من المدرس لطلبته، وإعلانات مالك المنصة (broadcasts)
 * للمستهدفين بها فعلًا.
 *
 * فلترة الجمهور تتم في الاستعلام/المطابقة الخادمية، لا في المكوّن الذي
 * يعرض: الطالب لا يستطيع أن يستلم إشعارًا لم يُوجَّه إليه ولو نادت
 * الصفحة أي شيء آخر. لا يوجد أي إرسال خارجي في هذا الملف: زر واتساب
 * في شاشة المدرس يفتح محادثة برسالة جاهزة، والإرسال بيد صاحبه،
 * وإعلان قناته «whatsapp» وحده لا يظهر داخل المنصة ولا يُرسل تلقائيًا.
 */

export interface StudentNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  /** teacher = من مدرسه، platform = إعلان مالك المنصة. */
  source: "teacher" | "platform";
  teacherName?: string | null;
  subject?: string | null;
  groupName?: string | null;
  kind?: string | null;
  actionUrl?: string | null;
}

interface Recipient {
  teacherId: string;
  groupId: string | null;
}

async function recipientsFor(userId: string): Promise<Recipient[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("students")
    .select("teacher_id, group_id")
    .eq("portal_user_id", userId)
    .eq("is_active", true)
    .limit(100);
  return (data ?? []).map((row: any) => ({
    teacherId: row.teacher_id as string,
    groupId: (row.group_id as string) ?? null,
  }));
}
async function recipientFor(userId: string): Promise<Recipient | null> {
  return (await recipientsFor(userId))[0] ?? null;
}

const BROADCAST_COLUMNS =
  "id, title, body, audience_scope, plan_id, audience_system_id, audience_grade_id, audience_track_id, delivery_channel, status, starts_at, ends_at, created_at";
const BROADCAST_COLUMNS_LEGACY =
  "id, title, body, audience_scope, plan_id, delivery_channel, status, starts_at, ends_at, created_at";

/**
 * الإعلانات المنشورة السارية داخل المنصة. قبل migration 057 أعمدة
 * الاستهداف غير موجودة: نرجع للأعمدة القديمة (الكل/خطة فقط) بدل
 * كسر صفحة الإشعارات كلها.
 */
async function liveBroadcasts(): Promise<BroadcastRow[]> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  // eslint-disable-next-line
  const table = (admin as any).from("broadcasts");
  const full = await table
    .select(BROADCAST_COLUMNS)
    .eq("status", "published")
    .in("delivery_channel", ["dashboard", "both"])
    .lte("starts_at", nowIso)
    .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
    .order("starts_at", { ascending: false })
    .limit(50);
  if (!full.error) {
    return ((full.data ?? []) as BroadcastRow[]).filter((row) => isLiveDashboardBroadcast(row));
  }
  // eslint-disable-next-line
  const legacy = await (admin as any)
    .from("broadcasts")
    .select(BROADCAST_COLUMNS_LEGACY)
    .eq("status", "published")
    .in("delivery_channel", ["dashboard", "both"])
    .lte("starts_at", nowIso)
    .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
    .order("starts_at", { ascending: false })
    .limit(50);
  if (legacy.error) return [];
  return ((legacy.data ?? []) as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as BroadcastRow),
    audience_system_id: null,
    audience_grade_id: null,
    audience_track_id: null,
  })).filter((row) => isLiveDashboardBroadcast(row));
}

/** قراءات الإعلانات (migration 072)؛ قبل تطبيقها الإعلان يظهر غير مقروء. */
async function broadcastReadMap(userId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const admin = createAdminClient();
  // eslint-disable-next-line
  const { data, error } = await (admin as any)
    .from("broadcast_reads")
    .select("broadcast_id, read_at")
    .eq("user_id", userId)
    .in("broadcast_id", ids);
  if (error) return new Map();
  return new Map(
    ((data ?? []) as { broadcast_id: string; read_at: string }[]).map((r) => [
      r.broadcast_id,
      r.read_at,
    ])
  );
}

/** يعلّم إعلانات منصة كمقروءة؛ غياب جدول 070 لا يكسر تعليم الباقي. */
export async function markBroadcastsRead(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const admin = createAdminClient();
  // eslint-disable-next-line
  await (admin as any)
    .from("broadcast_reads")
    .upsert(
      ids.map((id) => ({ broadcast_id: id, user_id: userId })),
      { onConflict: "broadcast_id,user_id", ignoreDuplicates: true }
    );
}

function toPlatformNotification(row: BroadcastRow, readAt: string | null): StudentNotification {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    // تاريخ الإعلان للمستلم هو بدء سريانه، لا لحظة كتابة المسودة.
    createdAt: row.starts_at,
    readAt,
    source: "platform",
  };
}

async function studentAudienceProfile(userId: string): Promise<StudentAudienceProfile | null> {
  const admin = createAdminClient();
  // eslint-disable-next-line
  const { data, error } = await (admin as any)
    .from("student_profiles")
    .select("system_id, grade_id, track_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    systemId: (data.system_id as string) ?? null,
    gradeId: (data.grade_id as string) ?? null,
    trackId: (data.track_id as string) ?? null,
  };
}

/** إعلانات المنصة التي تستهدف هذا الطالب فعلًا. */
export async function broadcastsForStudent(userId: string): Promise<StudentNotification[]> {
  const [rows, profile] = await Promise.all([liveBroadcasts(), studentAudienceProfile(userId)]);
  const mine = rows.filter((row) => broadcastMatchesStudent(row, profile));
  const reads = await broadcastReadMap(userId, mine.map((row) => row.id));
  return mine.map((row) => toPlatformNotification(row, reads.get(row.id) ?? null));
}

/** إعلانات المنصة التي تستهدف هذا المدرس فعلًا (الكل/المدرسون/خطته). */
export async function broadcastsForTeacher(teacherId: string): Promise<StudentNotification[]> {
  const admin = createAdminClient();
  const [rows, subs] = await Promise.all([
    liveBroadcasts(),
    // eslint-disable-next-line
    (admin as any)
      .from("subscriptions")
      .select("plan_id")
      .eq("teacher_id", teacherId)
      .in("status", ["trial", "active"]),
  ]);
  const planIds = subs.error
    ? []
    : ((subs.data ?? []) as { plan_id: string }[]).map((row) => row.plan_id);
  const mine = rows.filter((row) => broadcastMatchesTeacher(row, planIds));
  const reads = await broadcastReadMap(teacherId, mine.map((row) => row.id));
  return mine.map((row) => toPlatformNotification(row, reads.get(row.id) ?? null));
}

/**
 * كل إشعار يخص هذا الطالب: إشعارات مدرسه (لكل طلبته أو مجموعته أو
 * موجّهة له شخصيًا) + إعلانات المنصة المستهدفة له. الطالب المستقل
 * بلا مدرس كان يرجع له [] دائمًا حتى من الإشعارات الموجّهة له
 * شخصيًا وإعلانات المنصة؛ دلوقتي يستلم ما يخصه من غير مدرس.
 */
export async function notificationsForStudent(userId: string): Promise<StudentNotification[]> {
  const [recipients, platform] = await Promise.all([
    recipientsFor(userId),
    broadcastsForStudent(userId),
  ]);
  const admin = createAdminClient();
  const teacherIds = [...new Set(recipients.map((r) => r.teacherId))];
  let teacherRows: Record<string, unknown>[] = [];
  if (teacherIds.length) {
    const { data, error } = await (admin as any)
      .from("notifications")
      .select("id, title, body, created_at, audience, group_id, kind, teacher_id, audience_user_id, action_url")
      .in("teacher_id", teacherIds)
      .order("created_at", { ascending: false })
      .limit(150);
    if (!error && data) {
      teacherRows = (data as Record<string, unknown>[]).filter((row) => {
        if (row.audience_user_id === userId) return true;
        return recipients.some((r) =>
          r.teacherId === row.teacher_id &&
          (row.audience === "all" || (row.audience === "group" && row.group_id === r.groupId))
        );
      });
    }
  } else {
    const { data } = await (admin as any)
      .from("notifications")
      .select("id, title, body, created_at, audience, group_id, kind, teacher_id, audience_user_id, action_url")
      .eq("audience_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    teacherRows = (data ?? []) as Record<string, unknown>[];
  }
  const ids = teacherRows.map((row) => row.id as string);
  const [{ data: reads }, { data: teachers }, { data: groups }] = await Promise.all([
    ids.length
      ? admin.from("notification_reads").select("notification_id, read_at").eq("user_id", userId).in("notification_id", ids)
      : Promise.resolve({ data: [] as { notification_id: string; read_at: string }[] }),
    teacherIds.length
      ? admin.from("teachers").select("id, name, subject").in("id", teacherIds)
      : Promise.resolve({ data: [] as any[] }),
    teacherRows.some((r) => r.group_id)
      ? admin.from("groups").select("id, name").in("id", [...new Set(teacherRows.map((r) => r.group_id as string | null).filter((id: string | null): id is string => Boolean(id)))])
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const readMap = new Map((reads ?? []).map((r: any) => [r.notification_id as string, r.read_at as string]));
  const teacherMap = new Map((teachers ?? []).map((t: any) => [t.id, t]));
  const groupMap = new Map((groups ?? []).map((g: any) => [g.id, g.name]));
  const merged: StudentNotification[] = [
    ...teacherRows.map((row) => ({
      id: row.id as string,
      title: row.title as string,
      body: row.body as string,
      createdAt: row.created_at as string,
      readAt: readMap.get(row.id as string) ?? null,
      source: "teacher" as const,
      teacherName: teacherMap.get(row.teacher_id as string)?.name ?? null,
      subject: teacherMap.get(row.teacher_id as string)?.subject ?? null,
      groupName: row.group_id ? groupMap.get(row.group_id as string) ?? null : null,
      kind: (row.kind as string) ?? null,
      actionUrl: (row.action_url as string) ?? null,
    })),
    ...platform,
  ];
  merged.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return merged.slice(0, 50);
}

export async function markNotificationsReadForStudent(userId: string, ids: string[]): Promise<boolean> {
  const all = await notificationsForStudent(userId);
  const allowed = new Set(all.filter((n) => n.source === "teacher").map((n) => n.id));
  const mine = [...new Set(ids)].filter((id) => allowed.has(id));
  const platformIds = [...new Set(ids)].filter((id) => all.some((n) => n.id === id && n.source === "platform"));
  await markBroadcastsRead(userId, platformIds);
  if (!mine.length) return true;
  const admin = createAdminClient();
  const { error } = await admin.from("notification_reads").upsert(
    mine.map((id) => ({ notification_id: id, user_id: userId })),
    { onConflict: "notification_id,user_id", ignoreDuplicates: true }
  );
  return !error;
}

export async function unreadCountForStudent(userId: string): Promise<number> {
  const all = await notificationsForStudent(userId);
  return all.filter((n) => !n.readAt).length;
}

/** يعلّم كل ما وصل لهذا الطالب كمقروء (إشعارات المدرس والإعلانات). */
export async function markAllReadForStudent(userId: string): Promise<boolean> {
  const all = await notificationsForStudent(userId);
  const unreadTeacher = all.filter((n) => !n.readAt && n.source === "teacher").map((n) => n.id);
  const unreadPlatform = all.filter((n) => !n.readAt && n.source === "platform").map((n) => n.id);
  await markBroadcastsRead(userId, unreadPlatform);
  if (unreadTeacher.length === 0) return true;
  const admin = createAdminClient();
  const { error } = await admin
    .from("notification_reads")
    .upsert(
      unreadTeacher.map((id) => ({ notification_id: id, user_id: userId })),
      { onConflict: "notification_id,user_id", ignoreDuplicates: true }
    );
  return !error;
}

/** رقم المدرس واسمه، لزر واتساب على كل إشعار. */
export async function teacherContactFor(
  userId: string
): Promise<{ name: string; phone: string } | null> {
  const recipient = await recipientFor(userId);
  if (!recipient) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("teachers")
    .select("name, phone")
    .eq("id", recipient.teacherId)
    .maybeSingle();
  if (!data) return null;
  return { name: (data.name as string) ?? "", phone: ((data.phone as string) ?? "").trim() };
}

export interface SentNotification {
  id: string;
  title: string;
  body: string;
  audience: "all" | "group";
  groupId: string | null;
  groupName: string | null;
  createdAt: string;
  readCount: number;
}

export async function sentNotifications(teacherId: string): Promise<SentNotification[]> {
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("notifications")
    .select("id, title, body, audience, group_id, created_at")
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (!rows?.length) return [];

  const groupIds = [...new Set(rows.map((r) => r.group_id).filter(Boolean))] as string[];
  const { data: groups } = groupIds.length
    ? await admin.from("groups").select("id, name").in("id", groupIds)
    : { data: [] as { id: string; name: string }[] };
  const groupNames = new Map((groups ?? []).map((g) => [g.id as string, g.name as string]));

  const ids = rows.map((r) => r.id as string);
  const { data: reads } = await admin
    .from("notification_reads")
    .select("notification_id")
    .in("notification_id", ids);
  const readCounts = new Map<string, number>();
  for (const row of reads ?? []) {
    const key = row.notification_id as string;
    readCounts.set(key, (readCounts.get(key) ?? 0) + 1);
  }

  return rows.map((row) => ({
    id: row.id as string,
    title: row.title as string,
    body: row.body as string,
    audience: row.audience === "group" ? "group" : "all",
    groupId: (row.group_id as string) ?? null,
    groupName: row.group_id ? groupNames.get(row.group_id as string) ?? null : null,
    createdAt: row.created_at as string,
    readCount: readCounts.get(row.id as string) ?? 0,
  }));
}
