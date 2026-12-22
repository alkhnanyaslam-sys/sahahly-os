import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { guardOwnerApi, anyTable } from "@/lib/owner-ops";
import { auditOwnerAction, ownerJson } from "@/lib/owner-center";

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
  const denied = await guardOwnerApi(request, "payments.manage");
  if (denied) return denied;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return ownerJson({ error: "الطلب مش مظبوط." }, 400);
  const transition = TRANSITIONS[parsed.data.action];

  const admin = createAdminClient();
  const { data, error } = await anyTable(admin, "growth_commissions")
    .update({
      status: transition.to,
      reviewed_by: "owner",
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.commission_id)
    .in("status", transition.from)
    .select("id, teacher_id, commission_amount, status")
    .maybeSingle();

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
