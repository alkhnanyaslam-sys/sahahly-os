import { z } from "zod";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson } from "@/lib/owner-center";
import { saveTeacherPromoSettings } from "@/lib/growth-server";
import { firstZodError, uuidSchema } from "@/lib/validation";
import type { PromoPlanSetting } from "@/lib/growth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إعدادات برومو مدرس بعينه — مالك المنصة (superadmin) فقط، لا أي
 * دور إداري آخر: تفعيل/إيقاف الكود ونافذة صلاحيته وحد استخدامه،
 * ولكل باقة خصم وعمولة نسبة أو مبلغًا، أو null لرجوعها للافتراضي
 * العالمي في billing_plans. كل حفظ يتسجل في سجل التدقيق.
 */

const planSettingSchema = z
  .object({
    discount_kind: z.enum(["percent", "amount"]),
    discount_value: z.number().finite().min(0),
    commission_kind: z.enum(["percent", "amount"]),
    commission_value: z.number().finite().min(0),
  })
  .refine(
    (value) =>
      (value.discount_kind !== "percent" || value.discount_value <= 100) &&
      (value.commission_kind !== "percent" || value.commission_value <= 100),
    { message: "النسبة لازم تكون بين 0 و100." }
  )
  .nullable();

const bodySchema = z.object({
  is_active: z.boolean(),
  valid_from: z.string().datetime({ offset: true }).nullable(),
  valid_until: z.string().datetime({ offset: true }).nullable(),
  usage_limit: z.number().int().positive().nullable(),
  plans: z.object({
    smart: planSettingSchema,
    term: planSettingSchema,
    camp: planSettingSchema,
  }),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ teacherId: string }> }
) {
  if (!isSameOrigin(request)) {
    return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  }
  let actorId: string;
  try {
    actorId = (await requireApiSuperAdmin()).userId;
  } catch (error) {
    return ownerJson(
      { error: error instanceof ApiAuthError ? error.message : "غير مصرح." },
      error instanceof ApiAuthError ? error.status : 403
    );
  }

  const { teacherId } = await params;
  if (!uuidSchema.safeParse(teacherId).success) {
    return ownerJson({ error: "المدرس ده مش موجود." }, 404);
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return ownerJson({ error: firstZodError(parsed.error, "القيم مش مظبوطة.") }, 400);
  }
  const input = parsed.data;
  const plans = Object.fromEntries(
    (["smart", "term", "camp"] as const).map((key) => [
      key,
      input.plans[key]
        ? ({ plan_key: key, ...input.plans[key] } as PromoPlanSetting)
        : null,
    ])
  ) as Record<"smart" | "term" | "camp", PromoPlanSetting | null>;

  const result = await saveTeacherPromoSettings(teacherId, {
    is_active: input.is_active,
    valid_from: input.valid_from,
    valid_until: input.valid_until,
    usage_limit: input.usage_limit,
    plans,
  });
  if (result.error || !result.profile) {
    return ownerJson({ error: result.error ?? "مقدرناش نحفظ." }, result.status ?? 500);
  }

  await auditOwnerAction({
    action: "growth.promo_settings.update",
    entityType: "teacher",
    entityId: teacherId,
    actorId,
    details: {
      code: result.profile.code?.code ?? null,
      is_active: input.is_active,
      valid_from: input.valid_from,
      valid_until: input.valid_until,
      usage_limit: input.usage_limit,
      plans: input.plans,
    },
  });
  return ownerJson({ ok: true, profile: result.profile });
}
