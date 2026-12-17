import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth";
import { getStudentContext } from "@/lib/student-auth";

export const runtime = "nodejs";

const bodySchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(5) }),
});

/** تسجيل جهاز المستخدم (مدرس أو طالب) لاستقبال إشعارات المتصفح. */
export async function POST(request: Request) {
  const [teacher, student] = await Promise.all([getAuthContext(), getStudentContext()]);
  const userId = teacher?.userId ?? student?.userId ?? null;
  if (!userId) return Response.json({ error: "لازم تسجل دخول الأول." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "بيانات الإشعارات مش مظبوطة." }, { status: 400 });

  const admin = createAdminClient();
  // eslint-disable-next-line
  const table = admin.from("push_subscriptions") as any;
  const { error } = await table.upsert(
    {
      user_id: userId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      user_agent: request.headers.get("user-agent") ?? null,
    },
    { onConflict: "endpoint" }
  );

  if (error) return Response.json({ error: "مقدرناش نسجّل الجهاز." }, { status: 500 });
  return Response.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  const [teacher, student] = await Promise.all([getAuthContext(), getStudentContext()]);
  const userId = teacher?.userId ?? student?.userId ?? null;
  if (!userId) return Response.json({ error: "لازم تسجل دخول الأول." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const endpoint = body && typeof body === "object" ? (body as { endpoint?: string }).endpoint : null;
  if (!endpoint) return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });

  const admin = createAdminClient();
  // eslint-disable-next-line
  const table = admin.from("push_subscriptions") as any;
  await table.delete().eq("endpoint", endpoint).eq("user_id", userId);
  return Response.json({ ok: true });
}
