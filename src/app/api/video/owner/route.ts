import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { hashValue, videoPlaybackConfigured, videoStorageConfigured } from "@/lib/video-provider";
import { auditVideo, videoSettings } from "@/lib/video-server";

export const runtime = "nodejs";

/**
 * تحكم المالك الكامل في قسم الفيديو أي وقت: تفعيل/إيقاف أي مدرس،
 * تعديل الاتفاق (فيديوهات/مقاعد/سعر/مدة)، اعتماد طلبات الزيادة
 * وإعادة التفعيل، أسعار وحدود القسم، منح مرات، أكواد، تصفير أجهزة،
 * حذف محاضرة. كل إجراء بيتسجل في video_audit_events.
 */

async function authorize() {
  try {
    return { admin: await requireApiSuperAdmin(), response: null };
  } catch (error) {
    const response =
      error instanceof ApiAuthError
        ? Response.json({ error: error.message }, { status: error.status })
        : Response.json({ error: "غير مصرح." }, { status: 403 });
    return { admin: null, response };
  }
}

export async function GET() {
  const { admin: owner, response } = await authorize();
  if (!owner) return response;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const [settings, subs, orders, lectures, teachers, audit] = await Promise.all([
    videoSettings(admin),
    admin.from("video_addon_subscriptions").select("*").order("created_at", { ascending: false }).limit(200),
    admin.from("video_orders").select("*").order("created_at", { ascending: false }).limit(100),
    admin
      .from("video_lectures")
      .select("id, teacher_id, group_id, title, status, duration_seconds, compressed_size_bytes, published_at, expires_at, created_at")
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(100),
    admin.from("teachers").select("id, name, plan").order("name").limit(500),
    admin.from("video_audit_events").select("*").order("created_at", { ascending: false }).limit(50),
  ]);
  const teacherName = new Map(
    (teachers.data ?? []).map((t: { id: string; name: string }) => [t.id, t.name])
  );
  const { count: sessionsCount } = await admin
    .from("video_playback_sessions")
    .select("id", { count: "exact", head: true });
  const { data: revenueRows } = await admin
    .from("video_orders")
    .select("amount")
    .eq("status", "approved");
  return Response.json({
    ok: true,
    settings,
    storageConfigured: videoStorageConfigured(),
    playbackConfigured: videoPlaybackConfigured(),
    subscriptions: (subs.data ?? []).map((s: { teacher_id: string }) => ({
      ...s,
      teacherName: teacherName.get(s.teacher_id) ?? s.teacher_id,
    })),
    orders: (orders.data ?? []).map((o: { teacher_id: string }) => ({
      ...o,
      teacherName: teacherName.get(o.teacher_id) ?? o.teacher_id,
    })),
    lectures: (lectures.data ?? []).map((l: { teacher_id: string }) => ({
      ...l,
      teacherName: teacherName.get(l.teacher_id) ?? l.teacher_id,
    })),
    teachers: teachers.data ?? [],
    audit: audit.data ?? [],
    totals: {
      sessions: sessionsCount ?? 0,
      approvedRevenue: (revenueRows ?? []).reduce(
        (sum: number, row: { amount: number }) => sum + Number(row.amount ?? 0),
        0
      ),
    },
  });
}

const actionSchema = z.object({
  action: z.enum([
    "activate",
    "update_subscription",
    "suspend",
    "cancel",
    "approve_order",
    "reject_order",
    "update_settings",
    "grant_views",
    "create_code",
    "delete_lecture",
    "reset_devices",
  ]),
  subscriptionId: uuidSchema.optional(),
  teacherId: uuidSchema.optional(),
  orderId: uuidSchema.optional(),
  lectureId: uuidSchema.optional(),
  studentId: uuidSchema.optional(),
  portalUserId: uuidSchema.optional(),
  agreedVideos: z.number().int().min(0).max(200).optional(),
  agreedSeats: z.number().int().min(0).max(100000).optional(),
  basePrice: z.number().min(0).max(1000000).optional(),
  days: z.number().int().min(1).max(1095).optional(),
  quantity: z.number().int().min(1).max(100000).optional(),
  note: z.string().trim().max(1000).optional(),
  settings: z
    .object({
      base_price: z.number().min(0).optional(),
      list_price: z.number().min(0).optional(),
      launch_offer: z.boolean().optional(),
      extra_seat_price: z.number().min(0).optional(),
      reactivation_price: z.number().min(0).optional(),
      views_per_lecture: z.number().int().min(1).max(10).optional(),
      retention_days: z.number().int().min(1).max(365).optional(),
      max_devices: z.number().int().min(1).max(5).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const { admin: owner, response } = await authorize();
  if (!owner) return response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  const input = parsed.data;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const settings = await videoSettings(admin);

  if (input.action === "update_settings") {
    if (!input.settings) return Response.json({ error: "مفيش تعديلات." }, { status: 400 });
    const { error } = await admin
      .from("video_settings")
      .update({ ...input.settings, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) return Response.json({ error: "مقدرناش نحفظ الإعدادات." }, { status: 500 });
    if (input.settings.base_price != null) {
      await admin
        .from("billing_plans")
        .update({ price_amount: input.settings.base_price })
        .eq("audience", "teacher")
        .eq("code", "video_addon");
    }
    await auditVideo("owner", owner.userId, "update_settings", "video_settings", null, input.settings, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "approve_order" || input.action === "reject_order") {
    if (!input.orderId) return Response.json({ error: "اختار الطلب." }, { status: 400 });
    const { data: order } = await admin
      .from("video_orders")
      .select("*")
      .eq("id", input.orderId)
      .maybeSingle();
    if (!order || order.status !== "pending") {
      return Response.json({ error: "الطلب مش قيد المراجعة." }, { status: 409 });
    }
    if (input.action === "reject_order") {
      await admin
        .from("video_orders")
        .update({ status: "rejected", decided_by: owner.userId, decided_at: new Date().toISOString() })
        .eq("id", order.id);
      await auditVideo("owner", owner.userId, "reject_order", "video_order", order.id, {}, admin);
      return Response.json({ ok: true });
    }
    // اعتماد: بيطبق الأثر حسب نوع الطلب قبل تعليمه معتمد.
    if (order.kind === "seat_increase" || order.kind === "video_increase") {
      const { data: sub } = await admin
        .from("video_addon_subscriptions")
        .select("*")
        .eq("teacher_id", order.teacher_id)
        .in("status", ["pending", "active", "suspended"])
        .maybeSingle();
      if (!sub) return Response.json({ error: "المدرس معندوش اشتراك فيديو." }, { status: 409 });
      await admin
        .from("video_addon_subscriptions")
        .update(
          order.kind === "seat_increase"
            ? { agreed_seats: sub.agreed_seats + order.quantity, updated_at: new Date().toISOString() }
            : {
                agreed_videos_per_month: sub.agreed_videos_per_month + order.quantity,
                updated_at: new Date().toISOString(),
              }
        )
        .eq("id", sub.id);
    } else if (order.kind === "reactivation") {
      const { data: ent } = await admin
        .from("video_view_entitlements")
        .select("*")
        .eq("lecture_id", order.lecture_id)
        .eq("student_id", order.student_id)
        .maybeSingle();
      if (!ent) return Response.json({ error: "استحقاق الطالب مش موجود." }, { status: 409 });
      await admin
        .from("video_view_entitlements")
        .update({
          views_total: ent.views_total + settings.views_per_lecture,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ent.id);
    } else if (order.kind === "addon_activation") {
      const { data: sub } = await admin
        .from("video_addon_subscriptions")
        .select("*")
        .eq("teacher_id", order.teacher_id)
        .eq("status", "pending")
        .maybeSingle();
      if (!sub) return Response.json({ error: "مفيش اشتراك معلّق للمدرس ده." }, { status: 409 });
      await admin
        .from("video_addon_subscriptions")
        .update({
          status: "active",
          agreed_videos_per_month: input.agreedVideos ?? sub.agreed_videos_per_month,
          agreed_seats: input.agreedSeats ?? sub.agreed_seats,
          starts_at: new Date().toISOString(),
          ends_at: new Date(Date.now() + (input.days ?? 30) * 86400000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", sub.id);
    }
    await admin
      .from("video_orders")
      .update({ status: "approved", decided_by: owner.userId, decided_at: new Date().toISOString() })
      .eq("id", order.id);
    await auditVideo("owner", owner.userId, "approve_order", "video_order", order.id, { kind: order.kind }, admin);
    return Response.json({ ok: true });
  }

  if (
    input.action === "activate" ||
    input.action === "update_subscription" ||
    input.action === "suspend" ||
    input.action === "cancel"
  ) {
    let sub = null;
    if (input.subscriptionId) {
      const { data } = await admin
        .from("video_addon_subscriptions")
        .select("*")
        .eq("id", input.subscriptionId)
        .maybeSingle();
      sub = data;
    } else if (input.teacherId) {
      const { data } = await admin
        .from("video_addon_subscriptions")
        .select("*")
        .eq("teacher_id", input.teacherId)
        .in("status", ["pending", "active", "suspended"])
        .maybeSingle();
      sub = data;
      if (!sub && input.action === "activate") {
        const { data: created, error } = await admin
          .from("video_addon_subscriptions")
          .insert({
            teacher_id: input.teacherId,
            status: "active",
            agreed_videos_per_month: input.agreedVideos ?? 4,
            agreed_seats: input.agreedSeats ?? 0,
            base_price: input.basePrice ?? settings.base_price,
            starts_at: new Date().toISOString(),
            ends_at: new Date(Date.now() + (input.days ?? 30) * 86400000).toISOString(),
            note: input.note ?? null,
            created_by: owner.userId,
          })
          .select("*")
          .single();
        if (error) return Response.json({ error: "مقدرناش نفعّل المدرس." }, { status: 500 });
        await auditVideo("owner", owner.userId, "activate", "video_subscription", created.id, {}, admin);
        return Response.json({ ok: true, subscription: created });
      }
    }
    if (!sub) return Response.json({ error: "الاشتراك مش موجود." }, { status: 404 });
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.action === "activate") {
      patch.status = "active";
      patch.starts_at = sub.starts_at ?? new Date().toISOString();
      patch.ends_at = new Date(Date.now() + (input.days ?? 30) * 86400000).toISOString();
    }
    if (input.action === "suspend") patch.status = "suspended";
    if (input.action === "cancel") patch.status = "cancelled";
    if (input.agreedVideos != null) patch.agreed_videos_per_month = input.agreedVideos;
    if (input.agreedSeats != null) patch.agreed_seats = input.agreedSeats;
    if (input.basePrice != null) patch.base_price = input.basePrice;
    if (input.note != null) patch.note = input.note;
    if (input.action === "update_subscription" && input.days != null) {
      patch.ends_at = new Date(Date.now() + input.days * 86400000).toISOString();
    }
    const { data, error } = await admin
      .from("video_addon_subscriptions")
      .update(patch)
      .eq("id", sub.id)
      .select("*")
      .single();
    if (error) return Response.json({ error: "مقدرناش نحدّث الاشتراك." }, { status: 500 });
    await auditVideo("owner", owner.userId, input.action, "video_subscription", sub.id, patch, admin);
    return Response.json({ ok: true, subscription: data });
  }

  if (input.action === "delete_lecture") {
    if (!input.lectureId) return Response.json({ error: "اختار المحاضرة." }, { status: 400 });
    await admin
      .from("video_lectures")
      .update({ status: "deleted", deleted_at: new Date().toISOString() })
      .eq("id", input.lectureId);
    await auditVideo("owner", owner.userId, "delete_lecture", "video_lecture", input.lectureId, {}, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "create_code") {
    if (!input.lectureId) return Response.json({ error: "اختار المحاضرة." }, { status: 400 });
    const { data: lecture } = await admin
      .from("video_lectures")
      .select("id, teacher_id, expires_at")
      .eq("id", input.lectureId)
      .maybeSingle();
    if (!lecture) return Response.json({ error: "المحاضرة مش موجودة." }, { status: 404 });
    const raw = `NZV-${randomBytes(5).toString("hex").toUpperCase()}`;
    await admin.from("video_reactivation_codes").insert({
      code_hash: hashValue(raw),
      lecture_id: lecture.id,
      teacher_id: lecture.teacher_id,
      grant_views: settings.views_per_lecture,
      price: settings.reactivation_price,
      created_by: owner.userId,
      expires_at: lecture.expires_at,
    });
    await auditVideo("owner", owner.userId, "create_code", "video_lecture", lecture.id, {}, admin);
    return Response.json({ ok: true, code: raw });
  }

  if (input.action === "grant_views") {
    if (!input.lectureId || !input.studentId) {
      return Response.json({ error: "اختار محاضرة وطالب." }, { status: 400 });
    }
    const { data: ent } = await admin
      .from("video_view_entitlements")
      .select("*")
      .eq("lecture_id", input.lectureId)
      .eq("student_id", input.studentId)
      .maybeSingle();
    if (!ent) return Response.json({ error: "الطالب لسه ما بدأش المحاضرة دي." }, { status: 404 });
    await admin
      .from("video_view_entitlements")
      .update({ views_total: ent.views_total + (input.quantity ?? 1) })
      .eq("id", ent.id);
    await auditVideo("owner", owner.userId, "grant_views", "video_lecture", input.lectureId, {}, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "reset_devices") {
    if (!input.portalUserId) return Response.json({ error: "حدد حساب الطالب." }, { status: 400 });
    await admin
      .from("video_devices")
      .update({ reset_at: new Date().toISOString() })
      .eq("portal_user_id", input.portalUserId)
      .is("reset_at", null);
    await auditVideo("owner", owner.userId, "reset_devices", "video_device", input.portalUserId, {}, admin);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "إجراء غير معروف." }, { status: 400 });
}
