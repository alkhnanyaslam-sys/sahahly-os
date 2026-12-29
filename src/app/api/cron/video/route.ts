import { createAdminClient } from "@/lib/supabase/server";
import { deleteProviderObject } from "@/lib/video-provider";
import { auditVideo } from "@/lib/video-server";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * صيانة قسم الفيديو اليومية:
 * - محاضرة عدّى شهرها (expires_at) تتحذف من التخزين وتتعلّم expired،
 *   وملفاتها من bucket الخاص تتمسح. بيانات المشاهدة والنتائج بتفضل.
 * - جلسة مشاهدة خاملة أكتر من 15 دقيقة تتقفل (المرة محسوبة من البدء).
 * - اشتراك فيديو عدّى نهايته يبقى expired.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET مش مضبوط." }, { status: 500 });
  if ((request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return Response.json({ error: "مش مسموح." }, { status: 401 });
  }
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const nowIso = new Date().toISOString();

  const { data: expiredLectures } = await admin
    .from("video_lectures")
    .select("id, provider_key")
    .eq("status", "published")
    .lte("expires_at", nowIso)
    .limit(200);
  let deletedObjects = 0;
  for (const lecture of expiredLectures ?? []) {
    if (lecture.provider_key && (await deleteProviderObject(lecture.provider_key))) {
      deletedObjects += 1;
    }
    const { data: assets } = await admin
      .from("video_lecture_assets")
      .select("storage_path")
      .eq("lecture_id", lecture.id);
    const paths = (assets ?? []).map((a: { storage_path: string }) => a.storage_path);
    if (paths.length > 0) await admin.storage.from("video-assets").remove(paths);
    await admin
      .from("video_lectures")
      .update({ status: "expired", provider_key: null, updated_at: nowIso })
      .eq("id", lecture.id);
    await auditVideo("system", null, "retention_delete", "video_lecture", lecture.id, {}, admin);
  }

  const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: staleSessions } = await admin
    .from("video_playback_sessions")
    .update({ ended_at: nowIso, end_reason: "stale" })
    .is("ended_at", null)
    .lt("last_heartbeat_at", staleBefore)
    .select("id");

  const { data: expiredSubs } = await admin
    .from("video_addon_subscriptions")
    .update({ status: "expired", updated_at: nowIso })
    .eq("status", "active")
    .lte("ends_at", nowIso)
    .select("id");

  return Response.json({
    ok: true,
    expiredLectures: (expiredLectures ?? []).length,
    deletedObjects,
    staleSessions: (staleSessions ?? []).length,
    expiredSubscriptions: (expiredSubs ?? []).length,
  });
}
