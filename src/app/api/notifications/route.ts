import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { after } from "next/server";
import { sendPushToUsers, studentPortalIdsForTeacher } from "@/lib/web-push";
import { teacherNotificationTitle } from "@/lib/notification-copy";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    title: z.string().trim().min(2, "اكتب عنوانًا للإشعار.").max(120),
    body: z.string().trim().min(2, "اكتب نص الإشعار.").max(2000),
    audience: z.enum(["all", "group"]).default("all"),
    group_id: uuidSchema.nullable().optional(),
    group_ids: z.array(uuidSchema).max(100).optional(),
  })
  .refine((value) => value.audience === "all" || Boolean(value.group_id) || Boolean(value.group_ids?.length), {
    message: "اختار مجموعة واحدة على الأقل.",
    path: ["group_ids"],
  });

/** إنشاء إشعار داخلي. لا يرسل شيئًا خارج المنصة. */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("students.manage");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const admin = createAdminClient();
  const groupIds = parsed.data.audience === "group"
    ? [...new Set([...(parsed.data.group_ids ?? []), ...(parsed.data.group_id ? [parsed.data.group_id] : [])])]
    : [];
  const [{ data: teacher }, { data: groups }] = await Promise.all([
    admin.from("teachers").select("name, subject").eq("id", auth.teacherId).maybeSingle(),
    groupIds.length
      ? admin.from("groups").select("id, name").in("id", groupIds).eq("teacher_id", auth.teacherId)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  if (parsed.data.audience === "group" && (!groups || groups.length !== groupIds.length)) {
    return Response.json({ error: "في مجموعة مش موجودة أو مش بتاعتك." }, { status: 404 });
  }
  const groupNames = new Map((groups ?? []).map((group) => [group.id as string, group.name as string]));
  const displayTitle = (groupName?: string | null) => teacherNotificationTitle({
    teacherName: teacher?.name,
    subject: teacher?.subject,
    groupName: groupName ?? "كل مجموعاتك",
    kind: "announcement",
    headline: parsed.data.title,
  });
  const rows = parsed.data.audience === "group"
    ? groupIds.map((groupId) => ({
        teacher_id: auth.teacherId, title: displayTitle(groupNames.get(groupId)), body: parsed.data.body,
        audience: "group", group_id: groupId, kind: "teacher_message", action_url: "/student/notifications",
      }))
    : [{
        teacher_id: auth.teacherId, title: displayTitle(), body: parsed.data.body,
        audience: "all", group_id: null, kind: "teacher_message", action_url: "/student/notifications",
      }];
  const { data, error } = await (admin as any).from("notifications").insert(rows).select("id");
  if (error || !data?.length) {
    return Response.json({ error: "مقدرناش نحفظ الإشعار. جرّب تاني." }, { status: 500 });
  }
  after(async () => {
    const sets = await Promise.all(
      (parsed.data.audience === "group" ? groupIds : [null]).map((groupId) =>
        studentPortalIdsForTeacher(auth.teacherId, groupId))
    );
    const userIds = [...new Set(sets.flat())];
    await sendPushToUsers(userIds, "announcement", {
      title: displayTitle(groupIds.length === 1 ? groupNames.get(groupIds[0]) : groupIds.length > 1 ? `${groupIds.length} مجموعات` : null),
      body: parsed.data.body.slice(0, 180),
      url: "/student/notifications",
      tag: `announcement-${data[0].id}`,
    }, `teacher-announcement:${data[0].id}`);
  });
  return Response.json({ ok: true, id: data[0].id, ids: data.map((row: any) => row.id) }, { status: 201 });
}
