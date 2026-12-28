import { firstZodError } from "@/lib/validation";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { nextEndsAt, type EntitlementAction, type EntitlementKind } from "@/lib/entitlements";
import { auditOwnerAction } from "@/lib/owner-center";

export const runtime = "nodejs";

const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

const bodySchema = z.object({
  kind: z.enum(["teacher", "student"]),
  subject_id: z.string().uuid("الحساب مش موجود."),
  action: z.enum(["month", "quarter", "extend", "stop", "full_access", "full_access_off"]),
});

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** تفعيل/تمديد/إيقاف حساب مدرس أو طالب. المالك بس. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  let actor;
  try {
    actor = await requireApiAdminScope("users.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("الطلب مش مظبوط. جرّب تاني.", 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(firstZodError(parsed.error, "الطلب مش مظبوط."), 400);

  const { kind, subject_id, action } = parsed.data as {
    kind: EntitlementKind;
    subject_id: string;
    action: EntitlementAction;
  };
  // الوصول الكامل الدائم تجاوز لكل الباقات: المالك بس، مش أي admin.
  if ((action === "full_access" || action === "full_access_off") && actor.role !== "owner") {
    return fail("منح الوصول الكامل أو إلغاؤه للمالك بس.", 403);
  }
  const actorLabel = `${actor.role}:${actor.userId}`;
  const admin = createAdminClient();
  // eslint-disable-next-line
  const table = admin.from("account_entitlements") as any;

  // نتأكد إن الحساب موجود فعلًا قبل ما نكتب عليه.
  const source = kind === "teacher" ? "teachers" : "students";
  const { data: subject } = await admin.from(source).select("id").eq("id", subject_id).maybeSingle();
  if (!subject) return fail("الحساب مش موجود.", 404);

  const { data: existing } = await table
    .select("id, status, ends_at")
    .eq("kind", kind)
    .eq("subject_id", subject_id)
    .maybeSingle();

  // الوصول الكامل مفتاح مستقل: بيمنح كل الباقات للحساب ويتشال بنفس الزرار،
  // واللي منحه بيتسجل مع التاريخ في granted_by.
  if (action === "full_access" || action === "full_access_off") {
    const now = new Date().toISOString();
    const payload = {
      kind,
      subject_id,
      status: existing?.status === "stopped" ? "stopped" : "active",
      ends_at: existing?.ends_at ?? null,
      full_access: action === "full_access",
      granted_by: action === "full_access" ? actorLabel : null,
      updated_at: now,
    };
    const { error } = existing
      ? await table.update(payload).eq("id", existing.id)
      : await table.insert(payload);
    if (error) return fail("مقدرناش نحفظ التغيير. جرّب تاني.", 500);
    await auditOwnerAction({
      action: `entitlement.${action}`,
      entityType: kind,
      entityId: subject_id,
      details: { full_access: payload.full_access },
    });
    return NextResponse.json(
      { ok: true, kind, subject_id, full_access: payload.full_access },
      { headers: HEADERS }
    );
  }

  const endsAt =
    action === "stop" ? existing?.ends_at ?? null : nextEndsAt(existing?.ends_at, action).toISOString();
  const status = action === "stop" ? "stopped" : "active";
  const now = new Date().toISOString();

  const payload = {
    kind,
    subject_id,
    status,
    ends_at: endsAt,
    // الإيقاف يلغي الوصول الكامل كمان، وإلا الحساب الموقوف يفضل متجاوزًا.
    ...(action === "stop" ? { full_access: false } : {}),
    granted_by: actorLabel,
    updated_at: now,
  };

  const { error } = existing
    ? await table.update(payload).eq("id", existing.id)
    : await table.insert({ ...payload, created_at: now });

  if (error) return fail("مقدرناش نسجّل التفعيل. جرّب تاني.", 500);

  await auditOwnerAction({
    action: `entitlement.${action}`,
    entityType: kind,
    entityId: subject_id,
    details: { status, ends_at: endsAt },
  });

  // للمدرس بنحدّث الحالة اللي القفل الحالي بيقراها، من غير ما نغيّر منطق القفل.
  if (kind === "teacher") {
    await admin
      .from("teachers")
      .update({ subscription_status: status === "stopped" ? "expired" : "active" })
      .eq("id", subject_id);
  }

  return NextResponse.json({ ok: true, status, ends_at: endsAt }, { headers: HEADERS });
}
