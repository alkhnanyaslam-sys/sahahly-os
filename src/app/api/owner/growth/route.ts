import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { anyTable } from "@/lib/owner-ops";
import { auditOwnerAction, isSameOrigin, ownerJson } from "@/lib/owner-center";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** اعتماد/صرف/إلغاء عمولة مدرس — انتقالات شرطية بسجل تدقيق. */
const bodySchema = z.object({
  commission_id: z.string().uuid(),
  action: z.enum(["approve", "mark_paid", "cancel"]),
});

const TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  approve: { from: ["pending"], to: "approved" },
  mark_paid: { from: ["approved"], to: "paid" },
  cancel: { from: ["pending", "approved"], to: "cancelled" },
};

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  let actorId: string;
  try {
    actorId = (await requireApiSuperAdmin()).userId;
  } catch (error) {
    return ownerJson(
      { error: error instanceof ApiAuthError ? error.message : "غير مصرح." },
      error instanceof ApiAuthError ? error.status : 403
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return ownerJson({ error: "الطلب مش مظبوط." }, 400);
  const transition = TRANSITIONS[parsed.data.action];

  const admin = createAdminClient();
  if (parsed.data.action === "approve") {
    const { data: existing } = await anyTable(admin, "growth_commissions")
      .select("id, status, eligible_at")
      .eq("id", parsed.data.commission_id)
      .maybeSingle();
    if (!existing) return ownerJson({ error: "العمولة دي مش موجودة." }, 404);
    const eligibleAt = existing.eligible_at ? Date.parse(String(existing.eligible_at)) : NaN;
    if (Number.isFinite(eligibleAt) && eligibleAt > Date.now()) {
      return ownerJson(
        { error: `العمولة مؤجلة لحد ${new Date(eligibleAt).toISOString().slice(0, 10)} — الصرف بعد إكمال أول شهر أو انتهاء استرداد الترم.`, eligible_at: existing.eligible_at },
        409
      );
    }
  }
  const payload: Record<string, unknown> = {
    status: transition.to,
    reviewed_by: actorId,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.action === "mark_paid") payload.paid_at = payload.updated_at;
  if (parsed.data.action === "cancel") payload.cancel_reason = "owner_cancelled";
  let { data, error } = await anyTable(admin, "growth_commissions")
    .update(payload)
    .eq("id", parsed.data.commission_id)
    .in("status", transition.from)
    .select("id, teacher_id, commission_amount, status")
    .maybeSingle();

  if (error) {
    const { paid_at: _p, cancel_reason: _c, ...legacy } = payload;
    const retry = await anyTable(admin, "growth_commissions")
      .update(legacy)
      .eq("id", parsed.data.commission_id)
      .in("status", transition.from)
      .select("id, teacher_id, commission_amount, status")
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error) return ownerJson({ error: "مقدرناش نحدّث العمولة. جرّب تاني." }, 500);
  if (!data) return ownerJson({ error: "العمولة دي حالتها اتغيرت أو مش موجودة." }, 409);

  await auditOwnerAction({
    action: `growth.commission.${parsed.data.action}`,
    entityType: "growth_commission",
    entityId: data.id,
    details: { teacher_id: data.teacher_id, amount: data.commission_amount, status: data.status },
  });
  return ownerJson({ ok: true, commission: data });
}
