import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { getPlatformAdmin } from "@/lib/auth";
import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, guardOwnerApi } from "@/lib/owner-ops";
import {
  PLATFORM_SETTINGS_TAG,
  platformSettingsFresh,
} from "@/lib/platform-settings";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إعدادات المنصة الموصولة بالكود فعليًا — للمالك بس (settings.write):
 * - platform_name: عنوان المتصفح والهوية والتذييل وصفحة الصيانة.
 * - currency: وحدة الأسعار في اللاندنج وصفحة اشتراك الطالب ومدفوعات المالك.
 * - maintenance_mode + maintenance_message: صفحة صيانة للزوار والطلاب
 *   والمدرسين من الـ middleware، مع استثناء جلسة بوابة الإدارة.
 * - registration_enabled: بيقفل تسجيل المدرسين والطلاب الجدد خادميًا.
 * - default_trial_days: تجربة الحسابات الجديدة (مدرس عند التسجيل،
 *   وطالب محسوبة من تاريخ إنشاء حسابه).
 * - owner_idle_timeout_seconds: مدة جلسة بوابة الإدارة عند الدخول.
 * - packages: تبويب الباقات عبر /api/owner/packages.
 * require_owner_mfa علم سياسة للعرض: الكود مطلوب فقط لمن سجّل عامل
 * TOTP من صفحة الأمان (/api/owner/mfa)، والعلم وحده لا يقفل الدخول.
 * أعمدة الأسرار في platform_settings لا تُقرأ ولا تُكتب من هنا أبدًا.
 */

const bodySchema = z
  .object({
    owner_idle_timeout_minutes: z.number().int().min(5).max(720).optional(),
    platform_name: z.string().trim().min(2).max(60).optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "كود العملة لازم يكون 3 حروف زي EGP.")
      .optional(),
    maintenance_mode: z.boolean().optional(),
    maintenance_message: z.string().trim().min(4).max(300).optional(),
    registration_enabled: z.boolean().optional(),
    default_trial_days: z.number().int().min(0).max(90).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "مفيش إعدادات للحفظ.",
  });

export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, "settings.write");
  if (denied) return denied;
  const actor = await getPlatformAdmin();

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return ownerJson(
      { error: parsed.error.issues[0]?.message ?? "القيم مش مظبوطة." },
      400
    );
  }
  const input = parsed.data;
  const admin = createAdminClient();

  const before = await platformSettingsFresh().catch(() => null);
  const { data: beforeRow } = await anyTable(admin, "platform_settings")
    .select("owner_idle_timeout_seconds")
    .eq("id", 1)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  const beforeIdle =
    (beforeRow as { owner_idle_timeout_seconds?: number } | null)
      ?.owner_idle_timeout_seconds ?? null;

  const update: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    updated_by: actor?.userId ?? null,
  };
  if (input.owner_idle_timeout_minutes !== undefined) {
    update.owner_idle_timeout_seconds = input.owner_idle_timeout_minutes * 60;
  }
  if (input.platform_name !== undefined) update.platform_name = input.platform_name;
  if (input.currency !== undefined) update.currency = input.currency;
  if (input.maintenance_mode !== undefined) {
    update.maintenance_mode = input.maintenance_mode;
  }
  if (input.maintenance_message !== undefined) {
    update.maintenance_message = input.maintenance_message;
  }
  if (input.registration_enabled !== undefined) {
    update.registration_enabled = input.registration_enabled;
  }
  if (input.default_trial_days !== undefined) {
    update.default_trial_days = input.default_trial_days;
  }

  const { error } = await anyTable(admin, "platform_settings")
    .update(update)
    .eq("id", 1)
    .abortSignal(ownerTimeout());
  if (error) {
    await auditOwnerAction({
      action: "owner.settings.update",
      entityType: "platform_settings",
      entityId: "1",
      outcome: "failure",
      details: { fields: Object.keys(update), reason: error.message },
    });
    return ownerJson({ error: "مقدرناش نحفظ الإعدادات. جرّب تاني." }, 500);
  }

  // الكاش يبطل فورًا: الصيانة والتسجيل والاسم والعملة والتجربة
  // يبان أثرهم من الطلب اللي بعده (اللاندنج ISR بحد أقصى دقيقة).
  revalidateTag(PLATFORM_SETTINGS_TAG);
  revalidatePath("/", "layout");

  const after = await platformSettingsFresh().catch(() => null);
  await auditOwnerAction({
    action: "owner.settings.update",
    entityType: "platform_settings",
    entityId: "1",
    details: {
      before: before
        ? { ...before, owner_idle_timeout_seconds: beforeIdle }
        : null,
      after: after
        ? {
            ...after,
            owner_idle_timeout_seconds:
              (update.owner_idle_timeout_seconds as number | undefined) ??
              beforeIdle,
          }
        : update,
    },
  });
  return ownerJson({ ok: true, settings: after });
}
