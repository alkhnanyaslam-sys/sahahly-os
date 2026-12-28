import { createAdminClient } from "@/lib/supabase/server";

/**
 * إشعارات داخلية من المدرس لطلبته.
 *
 * فلترة الجمهور تتم في الاستعلام نفسه، لا في المكوّن الذي يعرض:
 * الطالب لا يستطيع أن يستلم إشعارًا لم يُوجَّه إليه ولو نادت الصفحة أي شيء آخر.
 * لا يوجد أي إرسال خارجي في هذا الملف: زر واتساب في شاشة المدرس يفتح محادثة
 * برسالة جاهزة، والإرسال بيد صاحبه.
 */

export interface StudentNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

interface Recipient {
  teacherId: string;
  groupId: string | null;
}

async function recipientFor(userId: string): Promise<Recipient | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("students")
    .select("teacher_id, group_id")
    .eq("portal_user_id", userId)
    .maybeSingle();
  if (!data) return null;
  return { teacherId: data.teacher_id as string, groupId: (data.group_id as string) ?? null };
}

/** كل إشعار يخص هذا الطالب: لكل طلبة المدرس، أو لمجموعته هو. */
export async function notificationsForStudent(userId: string): Promise<StudentNotification[]> {
  const recipient = await recipientFor(userId);
  if (!recipient) return [];
  const admin = createAdminClient();

  let query = admin
    .from("notifications")
    .select("id, title, body, created_at, audience, group_id, kind")
    .eq("teacher_id", recipient.teacherId)
    .order("created_at", { ascending: false })
    .limit(50);

  // إشعارات المجموعة للجميع، وإشعارات موجّهة للطالب نفسه (تنبيه حصته).
  query = recipient.groupId
    ? query.or(
        `audience.eq.all,and(audience.eq.group,group_id.eq.${recipient.groupId}),audience_user_id.eq.${userId}`
      )
    : query.or(`audience.eq.all,audience_user_id.eq.${userId}`);

  const { data: rows, error } = await query;
  if (error || !rows) return [];

  const ids = rows.map((row) => row.id as string);
  const { data: reads } = ids.length
    ? await admin
        .from("notification_reads")
        .select("notification_id, read_at")
        .eq("user_id", userId)
        .in("notification_id", ids)
    : { data: [] as { notification_id: string; read_at: string }[] };

  const readMap = new Map((reads ?? []).map((r) => [r.notification_id as string, r.read_at as string]));

  return rows.map((row) => ({
    id: row.id as string,
    title: row.title as string,
    body: row.body as string,
    createdAt: row.created_at as string,
    readAt: readMap.get(row.id as string) ?? null,
  }));
}

export async function unreadCountForStudent(userId: string): Promise<number> {
  const all = await notificationsForStudent(userId);
  return all.filter((n) => !n.readAt).length;
}

/** يعلّم كل ما وصل لهذا الطالب كمقروء. */
export async function markAllReadForStudent(userId: string): Promise<boolean> {
  const all = await notificationsForStudent(userId);
  const unread = all.filter((n) => !n.readAt).map((n) => n.id);
  if (unread.length === 0) return true;
  const admin = createAdminClient();
  const { error } = await admin
    .from("notification_reads")
    .upsert(
      unread.map((id) => ({ notification_id: id, user_id: userId })),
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
