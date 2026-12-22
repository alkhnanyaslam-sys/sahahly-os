import { z } from "zod";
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
 * السكيما (migration 003): audience_scope all|plan، delivery_channel
 * dashboard|whatsapp|both، status draft|published|archived.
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
    audienceScope: z.enum(["all", "plan"]).default("all"),
    planId: z.string().uuid("الخطة غير صالحة.").nullable().optional(),
    deliveryChannel: z.enum(["dashboard", "whatsapp", "both"]).default("dashboard"),
    status: z.enum(["draft", "published"]).default("draft"),
    startsAt: z.string().datetime({ offset: true }).nullable().optional(),
    endsAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((value) => value.audienceScope !== "plan" || Boolean(value.planId), {
    message: "اختار الخطة المستهدفة.",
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
    return ownerJson({ error: parsed.error.issues[0]?.message ?? "البيانات مش مظبوطة." }, 400);
  }
  const input = parsed.data;
  const admin = createAdminClient();

  // خطة مستهدفة لازم تكون موجودة فعلًا قبل الحفظ.
  if (input.audienceScope === "plan" && input.planId) {
    // eslint-disable-next-line
    const { data: plan, error: planError } = await (admin as any)
      .from("plans")
      .select("id")
      .eq("id", input.planId)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (planError || !plan) {
      return ownerJson({ error: "الخطة المختارة مش موجودة أو جدول الخطط غير متاح." }, 400);
    }
  }

  const { data, error: insertError } = await broadcasts(admin)
    .insert({
      title: input.title,
      body: input.body,
      audience_scope: input.audienceScope,
      plan_id: input.audienceScope === "plan" ? input.planId : null,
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
        error:
          "مقدرناش نحفظ الإعلان. لو جدول broadcasts مش مطبّق في قاعدة البيانات طبّق migration 003 الأول.",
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
      delivery_channel: input.deliveryChannel,
      status: input.status,
    },
  });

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
    return ownerJson({ error: parsed.error.issues[0]?.message ?? "البيانات مش مظبوطة." }, 400);
  }

  const admin = createAdminClient();
  const { data, error: updateError } = await broadcasts(admin)
    .update({
      status: parsed.data.status,
      updated_by: owner.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.id)
    .select("id, title, status")
    .abortSignal(ownerTimeout())
    .maybeSingle();

  if (updateError) {
    return ownerJson({ error: "مقدرناش نحدّث حالة الإعلان. جرّب تاني." }, 503);
  }
  if (!data) return ownerJson({ error: "الإعلان مش موجود." }, 404);

  await auditOwnerAction({
    action: `owner.broadcast.${parsed.data.status}`,
    entityType: "broadcast",
    entityId: data.id,
    details: { title: data.title, status: parsed.data.status },
  });

  return ownerJson({ broadcast: data });
}
