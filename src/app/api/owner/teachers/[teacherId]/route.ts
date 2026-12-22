import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { isUuid, table } from "@/lib/owner-people";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

/** تعديل مدرس / تعطيله / ملاحظة إدارية — المالك بس، وكل كتابة مدققة. */
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    name: z.string().trim().min(2).max(120),
    subject: z.string().trim().max(80),
    phone: z.string().trim().max(20),
    plan: z.enum(["starter", "pro", "center"]),
    subscriptionStatus: z.enum(["trial", "active", "expired"]),
  }),
  z.object({ action: z.literal("suspend"), suspended: z.boolean() }),
  z.object({ action: z.literal("note"), note: z.string().trim().min(1).max(500) }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ teacherId: string }> }
) {
  if (!isSameOrigin(request)) return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  try {
    await requireApiAdminScope("users.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
    return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  }
  const { teacherId } = await context.params;
  if (!isUuid(teacherId)) return ownerJson({ error: "المدرس مش موجود." }, 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return ownerJson({ error: firstZodError(parsed.error, "الطلب مش مظبوط.") }, 400);
  const input = parsed.data;

  const { data: existing } = await table("teachers")
    .select("id, name, plan, subscription_status, is_suspended")
    .eq("id", teacherId)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  if (!existing) return ownerJson({ error: "المدرس مش موجود." }, 404);

  if (input.action === "note") {
    await auditOwnerAction({
      action: "teacher.note",
      entityType: "teacher",
      entityId: teacherId,
      details: { note: input.note, teacher_name: existing.name },
    });
    return ownerJson({ ok: true });
  }

  const update =
    input.action === "suspend"
      ? { is_suspended: input.suspended }
      : {
          name: input.name,
          subject: input.subject || null,
          phone: input.phone || null,
          plan: input.plan,
          subscription_status: input.subscriptionStatus,
        };
  const { error } = await table("teachers")
    .update(update)
    .eq("id", teacherId)
    .abortSignal(ownerTimeout());
  if (error) {
    const duplicate = String(error.message ?? "").includes("duplicate") || error.code === "23505";
    return ownerJson(
      { error: duplicate ? "رقم الهاتف ده مستخدم لحساب تاني." : "مقدرناش نحفظ التغيير. جرّب تاني." },
      duplicate ? 409 : 500
    );
  }
  await auditOwnerAction({
    action: input.action === "suspend" ? (input.suspended ? "teacher.suspend" : "teacher.unsuspend") : "teacher.update",
    entityType: "teacher",
    entityId: teacherId,
    details: { before: existing, after: update },
  });
  return ownerJson({ ok: true });
}
