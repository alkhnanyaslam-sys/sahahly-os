import { createAdminClient } from "@/lib/supabase/server";

export interface StudentMembership {
  rosterId: string;
  studentCode: string;
  isActive: boolean;
  teacherId: string;
  teacherName: string;
  subject: string;
  groupId: string | null;
  groupName: string;
}

/** كل عضويات الطالب: مدرس/مادة/مجموعة/كود مستقل لكل علاقة. */
export async function membershipsForStudent(userId: string): Promise<StudentMembership[]> {
  const admin = createAdminClient();
  const { data: rows, error } = await (admin as any)
    .from("students")
    .select("id, student_code, is_active, teacher_id, group_id")
    .eq("portal_user_id", userId)
    .order("created_at", { ascending: true })
    .limit(100)
    .abortSignal(AbortSignal.timeout(3_500));
  if (error || !rows?.length) return [];
  const teacherIds: string[] = [...new Set((rows as any[]).map((r: any) => r.teacher_id as string))];
  const groupIds: string[] = [...new Set((rows as any[]).map((r: any) => r.group_id as string | null).filter((id: string | null): id is string => Boolean(id)))];
  const [{ data: teachers }, { data: groups }] = await Promise.all([
    admin.from("teachers").select("id, name, subject").in("id", teacherIds).abortSignal(AbortSignal.timeout(3_500)),
    groupIds.length
      ? admin.from("groups").select("id, name").in("id", groupIds).abortSignal(AbortSignal.timeout(3_500))
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const teacherMap = new Map((teachers ?? []).map((t: any) => [t.id, t]));
  const groupMap = new Map((groups ?? []).map((g: any) => [g.id, g.name]));
  return (rows as any[]).map((r: any) => ({
    rosterId: r.id,
    studentCode: r.student_code,
    isActive: Boolean(r.is_active),
    teacherId: r.teacher_id,
    teacherName: teacherMap.get(r.teacher_id)?.name ?? "مدرسك",
    subject: teacherMap.get(r.teacher_id)?.subject ?? "المادة",
    groupId: r.group_id ?? null,
    groupName: r.group_id ? groupMap.get(r.group_id) ?? "مجموعتك" : "من غير مجموعة",
  }));
}

export function groupMemberships(memberships: StudentMembership[]) {
  const map = new Map<string, { teacherId: string; teacherName: string; subject: string; rows: StudentMembership[] }>();
  for (const row of memberships) {
    const key = row.teacherId;
    if (!map.has(key)) map.set(key, { teacherId: row.teacherId, teacherName: row.teacherName, subject: row.subject, rows: [] });
    map.get(key)!.rows.push(row);
  }
  return [...map.values()];
}
