import { z } from "zod";
import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, guardOwnerApi } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إعدادات المنصة القابلة للتحرير فعليًا.
 *
 * فحص الكود أثبت أن الأعمدة دي بس من platform_settings بتتقرأ وتؤثر:
 * - packages (تبويب الباقات عبر /api/owner/packages الموجود)
 * - require_owner_mfa (بيقفل دخول المالك — تحذير فقط، لا يُفعَّل من هنا)
 * - owner_idle_timeout_seconds (مدة جلسة المالك في /api/owner/login)
 * باقي الأعمدة (platform_name/currency/maintenance_mode/
 * registration_enabled/default_trial_days/...) مفيش كود بيقراها،
 * فمش بنعرضها كإعدادات ولا بنكتبها — عمود مش مقروء هو زينة.
 * أعمدة الأسرار في الجدول لا تُقرأ ولا تُكتب من هنا أبدًا.
 */

const bodySchema = z.object({
  owner_idle_timeout_minutes: z.number().int().min(5).max(720),
});

export async function POST(request: Request) {
  const denied = await guardOwnerApi(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return ownerJson({ error: "مدة الجلسة لازم تكون بين 5 دقائق و12 ساعة." }, 400);
  }
  const seconds = parsed.data.owner_idle_timeout_minutes * 60;
  const admin = createAdminClient();

  const { data: before } = await anyTable(admin, "platform_settings")
    .select("owner_idle_timeout_seconds")
    .eq("id", 1)
    .abortSignal(ownerTimeout())
    .maybeSingle();

  const { error } = await anyTable(admin, "platform_settings")
    .update({ owner_idle_timeout_seconds: seconds, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .abortSignal(ownerTimeout());
  if (error) {
    await auditOwnerAction({
      action: "owner.settings.update",
      entityType: "platform_settings",
      entityId: "1",
      outcome: "failure",
      details: { field: "owner_idle_timeout_seconds", reason: error.message },
    });
    return ownerJson({ error: "مقدرناش نحفظ الإعداد. جرّب تاني." }, 500);
  }

  await auditOwnerAction({
    action: "owner.settings.update",
    entityType: "platform_settings",
    entityId: "1",
    details: {
      field: "owner_idle_timeout_seconds",
      before: (before as { owner_idle_timeout_seconds?: number } | null)?.owner_idle_timeout_seconds ?? null,
      after: seconds,
    },
  });
  return ownerJson({ ok: true, owner_idle_timeout_seconds: seconds });
}
