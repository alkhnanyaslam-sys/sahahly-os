import { z } from "zod";
import { after } from "next/server";
import { sendPushAnnouncement } from "@/lib/web-push";
import { platformNotificationTitle } from "@/lib/notification-copy";
import { firstZodError } from "@/lib/validation";
import { ApiAuthError, requireApiAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  auditOwnerAction,
  isSameOrigin,
  ownerJson,
  ownerTimeout,
} from "@/lib/owner-center";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إشعارات المالك: إنشاء إعلانات broadcasts (مسودة/منشور) وتغيير حالتها.
 * الجمهور: all|students|teachers|plan (003) + system|grade|track
 * (migration 057 — قبل تطبيقها الاستهداف الجديد يرجع 503 صريح،
 * لا نجاح وهمي). delivery_channel dashboard|whatsapp|both،
 * status draft|published|archived.
 * النشر هنا بيخلي الإعلان ساريًا في قناته؛ مفيش إرسال واتساب تلقائي
 * من هذا المسار.
 */

// eslint-disable-next-line
function broadcasts(admin: ReturnType<typeof createAdminClient>): any {
  // eslint-disable-next-line
  return (admin as any).from("broadcasts");
}

async function guard(request?: Request, scope: AdminScope = "notifications.manage") {
  if (request && !isSameOrigin(request)) {
    return { error: ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403) };
  }
  try {
    const admin = await requireApiAdminScope(scope);
    return { admin };
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return { error: ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403) };
    }
    return { error: ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403) };
  }
}

/**
 * إشعار ويب للإعلان المنشور — لمن فعّله بنفسه فقط، وللجمهور العام
 * (الكل/طلاب/مدرسون) فقط. الاستهداف الأدق (خطة/نظام/صف/شعبة) يفضل
 * داخل المنصة حتى لا يوصل إعلان لغير جمهوره. الإعلان المستقبلي لا
 * يُدفع قبل وقته، وكل إعلان يُدفع مرة واحدة بس (dedupe).
 */
function pushBroadcast(input: {
  id: string;
  title: string;
  body: string;
  audienceScope: string;
  startsAt: string | null;
}) {
  const audience =
    input.audienceScope === "all"
      ? "all"
      : input.audienceScope === "students"
        ? "students"
        : input.audienceScope === "teachers"
          ? "teachers"
          : null;
  if (!audience) return;
  if (input.startsAt && new Date(input.startsAt).getTime() > Date.now() + 5 * 60 * 1000) return;
  after(async () => {
    await sendPushAnnouncement(
      audience,
      {
        title: platformNotificationTitle(input.title),
        body: input.body.slice(0, 180),
        url: audience === "teachers" ? "/dashboard/notifications" : "/student/notifications",
        tag: `broadcast-${input.id}`,
      },
      `broadcast:${input.id}`
    );
  });
}

/** عدّادات حقيقية لشارة الشل: تذاكر مفتوحة + إعلانات منشورة/مسودات. */
export async function GET() {
  const { error } = await guard(undefined, "dashboard.view");
  if (error) return error;
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const [tickets, published, drafts] = await Promise.all([
    // eslint-disable-next-line
    (admin as any)
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"])
      .abortSignal(ownerTimeout()),
    broadcasts(admin)
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .lte("starts_at", nowIso)
      .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
      .abortSignal(ownerTimeout()),
    broadcasts(admin)
      .select("id", { count: "exact", head: true })
      .eq("status", "draft")
      .abortSignal(ownerTimeout()),
  ]);

  const openTickets = tickets.error ? null : (tickets.count ?? 0);
  return ownerJson({
    // الشارة = ما ينتظر رد المالك فعلًا؛ لو الجدول مش متاح مفيش رقم.
    ...(openTickets === null ? {} : { pending: openTickets }),
    openTickets,
    publishedBroadcasts: published.error ? null : (published.count ?? 0),
    draftBroadcasts: drafts.error ? null : (drafts.count ?? 0),
  });
}

const createSchema = z
  .object({
    title: z.string().trim().min(2, "العنوان قصير جدًا.").max(160, "العنوان طويل جدًا."),
    body: z.string().trim().min(2, "نص الإعلان قصير جدًا.").max(4000, "نص الإعلان طويل جدًا."),
    audienceScope: z
      .enum(["all", "students", "teachers", "plan", "system", "grade", "track"])
      .default("all"),
    planId: z.string().uuid("الخطة غير صالحة.").nullable().optional(),
    systemId: z.string().uuid("النظام غير صالح.").nullable().optional(),
    gradeId: z.string().uuid("الصف غير صالح.").nullable().optional(),
    trackId: z.string().uuid("الشعبة غير صالحة.").nullable().optional(),
    deliveryChannel: z.enum(["dashboard", "whatsapp", "both"]).default("dashboard"),
    status: z.enum(["draft", "published"]).default("draft"),
    startsAt: z.string().datetime({ offset: true }).nullable().optional(),
    endsAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((value) => value.audienceScope !== "plan" || Boolean(value.planId), {
    message: "اختار الخطة المستهدفة.",
  })
  .refine((value) => value.audienceScope !== "system" || Boolean(value.systemId), {
    message: "اختار النظام المستهدف.",
  })
  .refine((value) => value.audienceScope !== "grade" || Boolean(value.gradeId), {
    message: "اختار الصف المستهدف.",
  })
  .refine((value) => value.audienceScope !== "track" || Boolean(value.trackId), {
    message: "اختار الشعبة المستهدفة.",
  })
  .refine(
    (value) =>
      !value.startsAt || !value.endsAt || new Date(value.endsAt) > new Date(value.startsAt),
    { message: "تاريخ الانتهاء لازم يكون بعد تاريخ البدء." }
  );

export async function POST(request: Request) {
  const { admin: owner, error } = await guard(request);
  if (error || !owner) return error ?? ownerJson({ error: "غير مصرح." }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return ownerJson({ error: firstZodError(parsed.error) }, 400);
  }
  const input = parsed.data;
  const admin = createAdminClient();

  // الهدف المحدد لازم يكون موجودًا فعلًا قبل الحفظ (خطة/نظام/صف/شعبة).
  const targetChecks: { scope: string; table: string; id?: string | null; label: string }[] = [
    { scope: "plan", table: "plans", id: input.planId, label: "الخطة المختارة" },
    { scope: "system", table: "education_systems", id: input.systemId, label: "النظام المختار" },
    { scope: "grade", table: "education_grades", id: input.gradeId, label: "الصف المختار" },
    { scope: "track", table: "education_tracks", id: input.trackId, label: "الشعبة المختارة" },
  ];
  for (const check of targetChecks) {
    if (input.audienceScope !== check.scope || !check.id) continue;
    // eslint-disable-next-line
    const { data: target, error: targetError } = await (admin as any)
      .from(check.table)
      .select("id")
      .eq("id", check.id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (targetError || !target) {
      return ownerJson({ error: `${check.label} مش موجود أو جدوله غير متاح حاليًا.` }, 400);
    }
  }

  const needsTargetingMigration = ["students", "teachers", "system", "grade", "track"].includes(
    input.audienceScope
  );

  const { data, error: insertError } = await broadcasts(admin)
    .insert({
      title: input.title,
      body: input.body,
      audience_scope: input.audienceScope,
      plan_id: input.audienceScope === "plan" ? input.planId : null,
      audience_system_id: input.audienceScope === "system" ? input.systemId : null,
      audience_grade_id: input.audienceScope === "grade" ? input.gradeId : null,
      audience_track_id: input.audienceScope === "track" ? input.trackId : null,
      delivery_channel: input.deliveryChannel,
      status: input.status,
      starts_at: input.startsAt ?? new Date().toISOString(),
      ends_at: input.endsAt ?? null,
      created_by: owner.userId,
      updated_by: owner.userId,
    })
    .select("id, title, status, audience_scope, delivery_channel, starts_at, ends_at, created_at")
    .abortSignal(ownerTimeout())
    .single();

  if (insertError || !data) {
    return ownerJson(
      {
        error: needsTargetingMigration
          ? "مقدرناش نحفظ الإعلان: استهداف الطلاب/المدرسين/النظام/الصف/الشعبة محتاج migration 057 مطبّقة في قاعدة البيانات. لحد ما تتطبق، الاستهداف المتاح هو الكل أو خطة محددة."
          : "مقدرناش نحفظ الإعلان. لو جدول broadcasts مش مطبّق في قاعدة البيانات طبّق migration 003 الأول.",
      },
      503
    );
  }

  await auditOwnerAction({
    action: input.status === "published" ? "owner.broadcast.publish" : "owner.broadcast.create_draft",
    entityType: "broadcast",
    entityId: data.id,
    details: {
      title: input.title,
      audience_scope: input.audienceScope,
      plan_id: input.audienceScope === "plan" ? input.planId : null,
      audience_system_id: input.audienceScope === "system" ? input.systemId : null,
      audience_grade_id: input.audienceScope === "grade" ? input.gradeId : null,
      audience_track_id: input.audienceScope === "track" ? input.trackId : null,
      delivery_channel: input.deliveryChannel,
      status: input.status,
    },
  });

  if (input.status === "published") {
    pushBroadcast({
      id: data.id,
      title: input.title,
      body: input.body,
      audienceScope: input.audienceScope,
      startsAt: data.starts_at ?? null,
    });
  }
  return ownerJson({ broadcast: data }, 201);
}

const patchSchema = z.object({
  id: z.string().uuid("معرّف الإعلان غير صالح."),
  status: z.enum(["draft", "published", "archived"]),
});

/** نشر مسودة أو أرشفة إعلان أو إرجاعه مسودة — من غير حذف أبدًا. */
export async function PATCH(request: Request) {
  const { admin: owner, error } = await guard(request);
  if (error || !owner) return error ?? ownerJson({ error: "غير مصرح." }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return ownerJson({ error: firstZodError(parsed.error) }, 400);
  }

  const admin = createAdminClient();
  const { data, error: updateError } = await broadcasts(admin)
    .update({
      status: parsed.data.status,
      updated_by: owner.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.id)
    .select("id, title, body, status, audience_scope, starts_at")
    .abortSignal(ownerTimeout())
    .maybeSingle();

  if (updateError) {
    return ownerJson({ error: "مقدرناش نحدّث حالة الإعلان. جرّب تاني." }, 503);
  }
  if (!data) return ownerJson({ error: "الإعلان مش موجود." }, 404);

  if (parsed.data.status === "published") {
    pushBroadcast({
      id: data.id,
      title: data.title,
      body: data.body ?? "",
      audienceScope: data.audience_scope ?? "all",
      startsAt: data.starts_at ?? null,
    });
  }
  await auditOwnerAction({
    action: `owner.broadcast.${parsed.data.status}`,
    entityType: "broadcast",
    entityId: data.id,
    details: { title: data.title, status: parsed.data.status },
  });

  return ownerJson({ broadcast: data });
}
