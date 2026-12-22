import { z } from "zod";
import { getPlatformAdmin } from "@/lib/auth";
import {
  ASSIGNABLE_ADMIN_ROLES,
  isAssignableAdminRole,
} from "@/lib/admin-roles";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, guardOwnerApi } from "@/lib/owner-ops";
import { findAuthUserByEmail, normalizeEmail } from "@/lib/auth-user-lookup";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * تعيين الأدوار الإدارية المتدرجة — للمالك بس (roles.manage).
 * - التعيين بالبريد لحساب موجود أصلًا على المنصة، وبيتفعل فورًا.
 * - دور «المالك» مش قابل للتعيين، وصف المالك ما بيتعدّلش من هنا.
 * - التعطيل بيوقف الوصول فورًا (الدور بيتقرأ في كل طلب).
 * - كل تعيين/تعديل/تعطيل بيتسجل في admin_audit_log.
 * قبل تطبيق ترحيل الأدوار المسار بيرجع 503 واضح بدل ما يفشل بصمت.
 */

const assignSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(ASSIGNABLE_ADMIN_ROLES),
  is_active: z.boolean().default(true),
});

const updateSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(ASSIGNABLE_ADMIN_ROLES).optional(),
  is_active: z.boolean().optional(),
});

function rolesSchemaMissing(error: { code?: string; message?: string } | null) {
  return Boolean(
    error &&
      (error.code === "42703" ||
        error.code === "PGRST204" ||
        /role|is_active|granted_by/i.test(error.message ?? ""))
  );
}

const MIGRATION_MESSAGE =
  "ترحيل الأدوار الإدارية لسه ما اتطبقش على قاعدة البيانات، فتعيين الأدوار متوقف لحد ما يتطبق.";

export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, "roles.manage");
  if (denied) return denied;
  const actor = await getPlatformAdmin();

  const body = await request.json().catch(() => null);
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success || !isAssignableAdminRole(parsed.data.role)) {
    return ownerJson({ error: "اكتب بريد حساب موجود واختار دور إداري." }, 400);
  }
  const email = normalizeEmail(parsed.data.email);
  if (email === OWNER_EMAIL) {
    return ownerJson(
      { error: "ده بريد المالك نفسه، ودوره ما بيتعيّنش ولا بيتعدّل من هنا." },
      400
    );
  }

  const admin = createAdminClient();
  const lookup = await findAuthUserByEmail(admin, email);
  if (lookup.lookupFailed) {
    return ownerJson({ error: "مقدرناش ندور على الحساب دلوقتي. جرّب تاني." }, 503);
  }
  if (!lookup.user) {
    return ownerJson(
      { error: "مفيش حساب بالبريد ده على المنصة. الشخص يسجّل الأول وبعدين عيّن له الدور." },
      404
    );
  }
  if (!lookup.user.email_confirmed_at) {
    return ownerJson(
      { error: "الحساب ده بريده لسه مش متأكد، فمش هيقدر يدخل بوابة الإدارة." },
      400
    );
  }

  const { data: before } = await anyTable(admin, "platform_admins")
    .select("user_id, role, is_active")
    .eq("user_id", lookup.user.id)
    .abortSignal(ownerTimeout())
    .maybeSingle();

  const { error } = await anyTable(admin, "platform_admins")
    .upsert(
      {
        user_id: lookup.user.id,
        role: parsed.data.role,
        is_active: parsed.data.is_active,
        granted_by: actor?.userId ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .abortSignal(ownerTimeout());
  if (error) {
    if (rolesSchemaMissing(error)) return ownerJson({ error: MIGRATION_MESSAGE }, 503);
    await auditOwnerAction({
      action: "admin.role.assign",
      entityType: "platform_admins",
      entityId: lookup.user.id,
      outcome: "failure",
      details: { email, role: parsed.data.role, reason: error.message },
    });
    return ownerJson({ error: "مقدرناش نعيّن الدور. جرّب تاني." }, 500);
  }

  await auditOwnerAction({
    action: before ? "admin.role.update" : "admin.role.assign",
    entityType: "platform_admins",
    entityId: lookup.user.id,
    details: {
      email,
      before: before
        ? {
            role: (before as { role?: unknown }).role ?? null,
            is_active: (before as { is_active?: unknown }).is_active ?? null,
          }
        : null,
      after: { role: parsed.data.role, is_active: parsed.data.is_active },
    },
  });
  return ownerJson({ ok: true, user_id: lookup.user.id, email, role: parsed.data.role });
}

export async function PATCH(request: Request) {
  const denied = await guardOwnerApi(request, "roles.manage");
  if (denied) return denied;
  const actor = await getPlatformAdmin();

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success || (parsed.data.role === undefined && parsed.data.is_active === undefined)) {
    return ownerJson({ error: "اختار دور أو حالة تفعيل للتعديل." }, 400);
  }
  if (actor && parsed.data.user_id === actor.userId) {
    return ownerJson({ error: "دور المالك ما بيتعدّلش من هنا." }, 400);
  }

  const admin = createAdminClient();
  const { data: before, error: readError } = await anyTable(admin, "platform_admins")
    .select("user_id, role, is_active")
    .eq("user_id", parsed.data.user_id)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  if (readError && rolesSchemaMissing(readError)) {
    return ownerJson({ error: MIGRATION_MESSAGE }, 503);
  }
  if (!before) return ownerJson({ error: "الشخص ده مش في الطاقم الإداري." }, 404);
  if ((before as { role?: unknown }).role === "owner") {
    return ownerJson({ error: "دور المالك ما بيتعدّلش من هنا." }, 400);
  }

  const update: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    granted_by: actor?.userId ?? null,
  };
  if (parsed.data.role !== undefined) update.role = parsed.data.role;
  if (parsed.data.is_active !== undefined) update.is_active = parsed.data.is_active;

  const { error } = await anyTable(admin, "platform_admins")
    .update(update)
    .eq("user_id", parsed.data.user_id)
    .abortSignal(ownerTimeout());
  if (error) {
    if (rolesSchemaMissing(error)) return ownerJson({ error: MIGRATION_MESSAGE }, 503);
    return ownerJson({ error: "مقدرناش نعدّل الدور. جرّب تاني." }, 500);
  }

  await auditOwnerAction({
    action:
      parsed.data.is_active === false ? "admin.role.deactivate" : "admin.role.update",
    entityType: "platform_admins",
    entityId: parsed.data.user_id,
    details: {
      before: {
        role: (before as { role?: unknown }).role ?? null,
        is_active: (before as { is_active?: unknown }).is_active ?? null,
      },
      after: {
        role: parsed.data.role ?? (before as { role?: unknown }).role ?? null,
        is_active:
          parsed.data.is_active ??
          (before as { is_active?: unknown }).is_active ??
          null,
      },
    },
  });
  return ownerJson({ ok: true });
}
