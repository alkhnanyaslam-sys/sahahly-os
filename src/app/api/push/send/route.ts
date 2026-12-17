import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * إرسال إشعارات المتصفح للتنبيهات المستحقة.
 *
 * بياخد صفوف `notifications` اللي لسه ما اتبعتتش (pushed_at فاضي) وعندها
 * `audience_user_id`، ويبعت لكل الأجهزة المسجلة لصاحبها، وبعدين يعلّمها
 * اتبعتت. محمي بنفس سر الـcron.
 */
async function cronSecret(admin: ReturnType<typeof createAdminClient>): Promise<string> {
  const fromEnv = process.env.PUSH_CRON_SECRET ?? process.env.CRON_SECRET ?? "";
  if (fromEnv) return fromEnv;
  const { data } = await admin
    .from("platform_settings")
    .select("cron_secret")
    .limit(1)
    .maybeSingle<{ cron_secret: string | null }>();
  return data?.cron_secret ?? "";
}

async function vapidConfig(admin: ReturnType<typeof createAdminClient>) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.VAPID_SUBJECT ?? "";
  if (publicKey && privateKey && subject) return { publicKey, privateKey, subject };

  const { data } = await admin
    .from("platform_settings")
    .select("vapid_public, vapid_private, vapid_subject")
    .limit(1)
    .maybeSingle<{ vapid_public: string | null; vapid_private: string | null; vapid_subject: string | null }>();

  return {
    publicKey: publicKey || (data?.vapid_public ?? ""),
    privateKey: privateKey || (data?.vapid_private ?? ""),
    subject: subject || (data?.vapid_subject ?? ""),
  };
}

export async function POST(request: Request) {
  const admin = createAdminClient();

  const secret = await cronSecret(admin);
  const header = request.headers.get("x-cron-secret") ?? "";
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || (header !== secret && auth !== `Bearer ${secret}`)) {
    return Response.json({ error: "غير مصرح." }, { status: 403 });
  }

  const vapid = await vapidConfig(admin);
  if (!vapid.publicKey || !vapid.privateKey || !vapid.subject) {
    return Response.json({ error: "مفاتيح VAPID مش متظبطة." }, { status: 503 });
  }

  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  // eslint-disable-next-line
  const notifications = admin.from("notifications") as any;
  // eslint-disable-next-line
  const subscriptions = admin.from("push_subscriptions") as any;

  const { data: due } = await notifications
    .select("id, title, body, audience_user_id, kind")
    .not("audience_user_id", "is", null)
    .is("pushed_at", null)
    .order("created_at", { ascending: true })
    .limit(50);

  let sent = 0;
  let failed = 0;
  const gone: string[] = [];

  for (const row of (due ?? []) as {
    id: string;
    title: string;
    body: string;
    audience_user_id: string;
    kind: string;
  }[]) {
    const { data: devices } = await subscriptions
      .select("endpoint, p256dh, auth")
      .eq("user_id", row.audience_user_id);

    for (const device of (devices ?? []) as { endpoint: string; p256dh: string; auth: string }[]) {
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          JSON.stringify({
            title: row.title,
            body: row.body,
            url: row.kind.startsWith("lesson") ? "/student/lessons" : "/dashboard",
          })
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        const status = (error as { statusCode?: number }).statusCode;
        // 404/410 = الجهاز اتشال أو الإذن اتلغى: بنمسح الصف.
        if (status === 404 || status === 410) gone.push(device.endpoint);
      }
    }

    await notifications.update({ pushed_at: new Date().toISOString() }).eq("id", row.id);
  }

  for (const endpoint of gone) {
    await subscriptions.delete().eq("endpoint", endpoint);
  }

  return Response.json({ ok: true, notifications: (due ?? []).length, sent, failed, removed: gone.length });
}
