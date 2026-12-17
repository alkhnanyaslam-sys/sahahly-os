import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** المفتاح العام لـVAPID: بيتقرأ من متغير البيئة الأول، ولو مش موجود من إعدادات السيرفر. */
export async function GET() {
  const fromEnv = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  if (fromEnv) return Response.json({ key: fromEnv });

  const admin = createAdminClient();
  const { data } = await admin
    .from("platform_settings")
    .select("vapid_public")
    .limit(1)
    .maybeSingle<{ vapid_public: string | null }>();

  if (!data?.vapid_public) {
    return Response.json({ error: "الإشعارات مش متظبطة على السيرفر." }, { status: 503 });
  }
  return Response.json({ key: data.vapid_public });
}
