import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { hashValue, videoPlaybackConfigured, videoStorageConfigured } from "@/lib/video-provider";
import { auditVideo, notifyLectureGroup, reactivationSplit, videoSettings } from "@/lib/video-server";
import { videoPricingSentence } from "@/lib/pricing";
import { BILLING_PLANS_TAG } from "@/lib/live-pricing";
import { revalidatePath, revalidateTag } from "next/cache";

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
  const [settings, subs, orders, lectures, teachers, audit, codes, groups, seats, sessions, entitlements, assets] = await Promise.all([
    videoSettings(admin),
    admin.from("video_addon_subscriptions").select("*").order("created_at", { ascending: false }).limit(200),
    admin.from("video_orders").select("*").order("created_at", { ascending: false }).limit(100),
    admin
      .from("video_lectures")
      .select("id, teacher_id, group_id, title, description, status, duration_seconds, original_size_bytes, compressed_size_bytes, homework_assessment_id, exam_assessment_id, published_at, expires_at, created_at")
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(100),
    admin.from("teachers").select("id, name, plan").order("name").limit(500),
    admin.from("video_audit_events").select("*").order("created_at", { ascending: false }).limit(100),
    admin.from("video_reactivation_codes").select("id, lecture_id, teacher_id, grant_views, price, teacher_share_pct, teacher_commission_amount, owner_amount, status, used_by_student_id, used_at, expires_at, created_at").order("created_at", { ascending: false }).limit(200),
    admin.from("groups").select("id, teacher_id, name").order("name").limit(1000),
    admin.from("video_seat_assignments").select("*").is("released_at", null).limit(5000),
    admin.from("video_playback_sessions").select("id, lecture_id, student_id, watched_seconds, max_position_seconds, started_at, ended_at, end_reason").order("started_at", { ascending: false }).limit(5000),
    admin.from("video_view_entitlements").select("*").limit(5000),
    admin.from("video_lecture_assets").select("id, lecture_id, teacher_id, kind, title, mime_type, size_bytes, created_at").order("created_at", { ascending: false }).limit(1000),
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
  const groupName = new Map((groups.data ?? []).map((g: { id: string; name: string }) => [g.id, g.name]));
  const analytics = (lectures.data ?? []).map((lecture: { id: string; duration_seconds: number | null }) => {
    const lectureSessions = (sessions.data ?? []).filter((row: { lecture_id: string }) => row.lecture_id === lecture.id);
    const lectureEntitlements = (entitlements.data ?? []).filter((row: { lecture_id: string }) => row.lecture_id === lecture.id);
    const watched = lectureSessions.reduce((sum: number, row: { watched_seconds: number }) => sum + Number(row.watched_seconds ?? 0), 0);
    return {
      lectureId: lecture.id,
      viewers: new Set(lectureSessions.map((row: { student_id: string }) => row.student_id)).size,
      sessions: lectureSessions.length,
      watchedMinutes: Math.round(watched / 60),
      avgCompletionPct: lecture.duration_seconds && lectureSessions.length
        ? Math.min(100, Math.round((watched / lectureSessions.length / Number(lecture.duration_seconds)) * 100))
        : 0,
      exhausted: lectureEntitlements.filter((row: { views_used: number; views_total: number }) => row.views_used >= row.views_total).length,
    };
  });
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
    lectures: (lectures.data ?? []).map((l: { teacher_id: string; group_id: string }) => ({
      ...l,
      teacherName: teacherName.get(l.teacher_id) ?? l.teacher_id,
      groupName: groupName.get(l.group_id) ?? l.group_id,
    })),
    codes: codes.data ?? [],
    groups: groups.data ?? [],
    seats: seats.data ?? [],
    assets: assets.data ?? [],
    analytics,
    teachers: teachers.data ?? [],
    audit: audit.data ?? [],
    totals: {
      sessions: sessionsCount ?? 0,
      lectures: (lectures.data ?? []).length,
      activeSubscriptions: (subs.data ?? []).filter((row: { status: string }) => row.status === "active").length,
      seats: (seats.data ?? []).length,
      codesUnused: (codes.data ?? []).filter((row: { status: string }) => row.status === "unused").length,
      reactivationGross: (codes.data ?? []).filter((row: { status: string }) => row.status === "used").reduce((sum: number, row: { price: number }) => sum + Number(row.price ?? 0), 0) + (orders.data ?? []).filter((row: { kind: string; status: string }) => row.kind === "reactivation" && row.status === "approved").reduce((sum: number, row: { amount: number }) => sum + Number(row.amount ?? 0), 0),
      reactivationTeacherCommission: [...(codes.data ?? []).filter((row: { status: string }) => row.status === "used"), ...(orders.data ?? []).filter((row: { kind: string; status: string }) => row.kind === "reactivation" && row.status === "approved")].reduce((sum: number, row: { teacher_commission_amount?: number }) => sum + Number(row.teacher_commission_amount ?? 0), 0),
      reactivationOwnerAmount: [...(codes.data ?? []).filter((row: { status: string }) => row.status === "used"), ...(orders.data ?? []).filter((row: { kind: string; status: string }) => row.kind === "reactivation" && row.status === "approved")].reduce((sum: number, row: { owner_amount?: number }) => sum + Number(row.owner_amount ?? 0), 0),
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
    "update_lecture",
    "create_lecture",
    "revoke_code",
    "assign_seat",
    "release_seat",
    "reset_devices",
  ]),
  subscriptionId: uuidSchema.optional(),
  teacherId: uuidSchema.optional(),
  orderId: uuidSchema.optional(),
  lectureId: uuidSchema.optional(),
  studentId: uuidSchema.optional(),
  portalUserId: uuidSchema.optional(),
  codeId: uuidSchema.optional(),
  groupId: uuidSchema.optional(),
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  lectureStatus: z.enum(["draft", "pending_provider", "ready", "published", "archived", "expired", "deleted"]).optional(),
  expiresDays: z.number().int().min(1).max(365).optional(),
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
      included_seats: z.number().int().min(0).max(100000).optional(),
      extra_seat_price: z.number().min(0).optional(),
      reactivation_price: z.number().min(0).optional(),
      teacher_reactivation_share_pct: z.number().min(0).max(100).optional(),
      views_per_lecture: z.number().int().min(1).max(10).optional(),
      retention_days: z.number().int().min(1).max(365).optional(),
      max_devices: z.number().int().min(1).max(5).optional(),
      max_height: z.union([z.literal(360), z.literal(480), z.literal(720), z.literal(1080)]).optional(),
      max_duration_minutes: z.number().int().min(5).max(600).optional(),
      target_video_kbps: z.number().int().min(400).max(8000).optional(),
      target_audio_kbps: z.number().int().min(32).max(320).optional(),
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
    const nextSettings = { ...settings, ...input.settings };
    const pricingSentence = videoPricingSentence({
      basePrice: Number(nextSettings.base_price),
      listPrice: Number(nextSettings.list_price),
      launchOffer: nextSettings.launch_offer !== false,
      includedSeats: Number(nextSettings.included_seats ?? 0),
      seatPrice: Number(nextSettings.extra_seat_price),
      reactivationPrice: Number(nextSettings.reactivation_price),
    });
    await admin
      .from("billing_plans")
      .update({
        price_amount: nextSettings.launch_offer ? nextSettings.base_price : nextSettings.list_price,
        description: `إضافة منفصلة لباقة الاحتراف: محاضرات فيديو لمجموعة واحدة، مرتا مشاهدة لكل طالب، واجب وامتحان إلكتروني وتحليل مشاهدة. ${pricingSentence}`,
        features: [
          pricingSentence,
          "عدد فيديوهات الشهر بالاتفاق قبل التفعيل",
          `مرتا مشاهدة وإعادة تفعيل ${nextSettings.reactivation_price} جنيهًا`,
        ],
        updated_at: new Date().toISOString(),
      })
      .eq("audience", "teacher")
      .eq("code", "video_addon");
    revalidateTag(BILLING_PLANS_TAG);
    revalidatePath("/", "layout");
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
    const split = order.kind === "reactivation"
      ? reactivationSplit(Number(order.amount ?? settings.reactivation_price), settings.teacher_reactivation_share_pct)
      : null;
    await admin
      .from("video_orders")
      .update({
        status: "approved",
        decided_by: owner.userId,
        decided_at: new Date().toISOString(),
        ...(split ? {
          teacher_share_pct: split.teacherSharePct,
          teacher_commission_amount: split.teacherCommission,
          owner_amount: split.ownerAmount,
        } : {}),
      })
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

  if (input.action === "create_lecture") {
    if (!input.teacherId || !input.groupId || !input.title) {
      return Response.json({ error: "اختار مدرس ومجموعة واكتب عنوان المحاضرة." }, { status: 400 });
    }
    const { data: group } = await admin.from("groups").select("id, teacher_id").eq("id", input.groupId).maybeSingle();
    if (!group || group.teacher_id !== input.teacherId) {
      return Response.json({ error: "المجموعة دي مش تابعة للمدرس المختار." }, { status: 422 });
    }
    const { data: lecture, error } = await admin.from("video_lectures").insert({
      teacher_id: input.teacherId,
      group_id: input.groupId,
      title: input.title,
      description: input.description ?? null,
      status: input.lectureStatus ?? "pending_provider",
      expires_at: input.expiresDays ? new Date(Date.now() + input.expiresDays * 86400000).toISOString() : null,
    }).select("*").single();
    if (error) return Response.json({ error: "مقدرناش نضيف المحاضرة." }, { status: 500 });
    await auditVideo("owner", owner.userId, "create_lecture", "video_lecture", lecture.id, {}, admin);
    return Response.json({ ok: true, lecture });
  }

  if (input.action === "update_lecture") {
    if (!input.lectureId) return Response.json({ error: "اختار المحاضرة." }, { status: 400 });
    const { data: lecture } = await admin.from("video_lectures").select("*").eq("id", input.lectureId).maybeSingle();
    if (!lecture) return Response.json({ error: "المحاضرة مش موجودة." }, { status: 404 });
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.title != null) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.groupId) {
      const { data: group } = await admin.from("groups").select("id, teacher_id").eq("id", input.groupId).maybeSingle();
      if (!group || group.teacher_id !== lecture.teacher_id) {
        return Response.json({ error: "المجموعة دي مش تابعة لمدرس المحاضرة." }, { status: 422 });
      }
      patch.group_id = input.groupId;
    }
    if (input.lectureStatus) {
      patch.status = input.lectureStatus;
      patch.deleted_at = input.lectureStatus === "deleted" ? new Date().toISOString() : null;
      if (input.lectureStatus === "published") {
        patch.published_at = new Date().toISOString();
        patch.expires_at = new Date(Date.now() + (input.expiresDays ?? settings.retention_days) * 86400000).toISOString();
      }
    }
    if (input.expiresDays && input.lectureStatus !== "published") {
      patch.expires_at = new Date(Date.now() + input.expiresDays * 86400000).toISOString();
    }
    const { error } = await admin.from("video_lectures").update(patch).eq("id", lecture.id);
    if (error) return Response.json({ error: "مقدرناش نحدّث المحاضرة." }, { status: 500 });
    if (input.lectureStatus === "published" && lecture.status !== "published") {
      await notifyLectureGroup(
        lecture.teacher_id,
        String(patch.group_id ?? lecture.group_id),
        "محاضرة فيديو جديدة",
        `نزلت محاضرة «${String(patch.title ?? lecture.title)}» لمجموعتك. عندك ${settings.views_per_lecture} مرات مشاهدة، والخروج من المشاهدة بيستهلك مرة.`,
        admin
      );
    }
    await auditVideo("owner", owner.userId, "update_lecture", "video_lecture", lecture.id, patch, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "revoke_code") {
    if (!input.codeId) return Response.json({ error: "اختار الكود." }, { status: 400 });
    const { data: claimed } = await admin.from("video_reactivation_codes")
      .update({ status: "void" }).eq("id", input.codeId).eq("status", "unused").select("id, lecture_id").maybeSingle();
    if (!claimed) return Response.json({ error: "الكود مش متاح للإلغاء." }, { status: 409 });
    await auditVideo("owner", owner.userId, "revoke_code", "video_lecture", claimed.lecture_id, { codeId: claimed.id }, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "assign_seat" || input.action === "release_seat") {
    if (!input.teacherId || !input.studentId) return Response.json({ error: "اختار مدرس وطالب." }, { status: 400 });
    if (input.action === "release_seat") {
      await admin.from("video_seat_assignments").update({ released_at: new Date().toISOString() })
        .eq("teacher_id", input.teacherId).eq("student_id", input.studentId).is("released_at", null);
    } else {
      const { data: sub } = await admin.from("video_addon_subscriptions").select("*")
        .eq("teacher_id", input.teacherId).in("status", ["pending", "active", "suspended"]).maybeSingle();
      if (!sub) return Response.json({ error: "المدرس معندوش اشتراك فيديو." }, { status: 409 });
      const { error } = await admin.from("video_seat_assignments").insert({
        subscription_id: sub.id, teacher_id: input.teacherId, student_id: input.studentId,
      });
      if (error) return Response.json({ error: "المقعد موجود بالفعل أو تعذر إسناده." }, { status: 409 });
    }
    await auditVideo("owner", owner.userId, input.action, "video_seat", input.studentId, { teacherId: input.teacherId }, admin);
    return Response.json({ ok: true });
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
    const split = reactivationSplit(settings.reactivation_price, settings.teacher_reactivation_share_pct);
    await admin.from("video_reactivation_codes").insert({
      code_hash: hashValue(raw),
      lecture_id: lecture.id,
      teacher_id: lecture.teacher_id,
      grant_views: settings.views_per_lecture,
      price: settings.reactivation_price,
      teacher_share_pct: split.teacherSharePct,
      teacher_commission_amount: split.teacherCommission,
      owner_amount: split.ownerAmount,
      created_by: owner.userId,
      expires_at: lecture.expires_at,
    });
    await auditVideo("owner", owner.userId, "create_code", "video_lecture", lecture.id, split, admin);
    return Response.json({ ok: true, code: raw, price: settings.reactivation_price, ...split });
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
