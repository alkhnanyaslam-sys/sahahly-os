import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { after } from "next/server";
import { sendPushToUsers, studentPortalIdsForTeacher } from "@/lib/web-push";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    title: z.string().trim().min(2, "اكتب عنوانًا للإشعار.").max(120),
    body: z.string().trim().min(2, "اكتب نص الإشعار.").max(2000),
    audience: z.enum(["all", "group"]).default("all"),
    group_id: uuidSchema.nullable().optional(),
  })
  .refine((value) => value.audience === "all" || Boolean(value.group_id), {
    message: "اختار المجموعة.",
    path: ["group_id"],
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
  if (parsed.data.audience === "group") {
    const { data: group } = await admin
      .from("groups")
      .select("id")
      .eq("id", parsed.data.group_id!)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();
    if (!group) return Response.json({ error: "المجموعة مش موجودة." }, { status: 404 });
  }

  const { data, error } = await admin
    .from("notifications")
    .insert({
      teacher_id: auth.teacherId,
      title: parsed.data.title,
      body: parsed.data.body,
      audience: parsed.data.audience,
      group_id: parsed.data.audience === "group" ? parsed.data.group_id! : null,
    })
    .select("id")
    .single();

  if (error || !data) {
    return Response.json({ error: "مقدرناش نحفظ الإشعار. جرّب تاني." }, { status: 500 });
  }
  // نفس الإعلان يوصل إشعار ويب لمن فعّله بنفسه فقط.
  after(async () => {
    const userIds = await studentPortalIdsForTeacher(
      auth.teacherId,
      parsed.data.audience === "group" ? parsed.data.group_id! : null
    );
    await sendPushToUsers(
      userIds,
      "announcement",
      {
        title: parsed.data.title,
        body: parsed.data.body.slice(0, 180),
        url: "/student/notifications",
        tag: `announcement-${data.id}`,
      },
      `teacher-announcement:${data.id}`
    );
  });
  return Response.json({ ok: true, id: data.id }, { status: 201 });
}
