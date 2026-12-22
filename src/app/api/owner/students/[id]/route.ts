import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { isUuid, table } from "@/lib/owner-people";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * تعديل طالب منصة (student_profiles — ومنه الباقة الفعلية plan)
 * أو تفعيل/إيقاف طالب سنتر (students.is_active) أو ملاحظة إدارية.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    fullName: z.string().trim().min(2).max(120),
    whatsapp: z.string().trim().max(20),
    age: z.number().int().min(5).max(99).nullable(),
    country: z.string().trim().max(60),
    studyLanguage: z.enum(["ar", "en", "fr", "de"]),
    plan: z.enum(["free", "smart", "camp"]),
  }),
  z.object({ action: z.literal("center_active"), isActive: z.boolean() }),
  z.object({ action: z.literal("note"), note: z.string().trim().min(1).max(500) }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOrigin(request)) return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  try {
    await requireApiAdminScope("users.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
    return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  }
  const { id } = await context.params;
  if (!isUuid(id)) return ownerJson({ error: "الطالب مش موجود." }, 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return ownerJson({ error: firstZodError(parsed.error, "الطلب مش مظبوط.") }, 400);
  const input = parsed.data;

  if (input.action === "center_active") {
    const { data: existing } = await table("students")
      .select("id, name, is_active, teacher_id")
      .eq("id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (!existing) return ownerJson({ error: "الطالب مش موجود." }, 404);
    const { error } = await table("students")
      .update({ is_active: input.isActive })
      .eq("id", id)
      .abortSignal(ownerTimeout());
    if (error) return ownerJson({ error: "مقدرناش نحفظ التغيير. جرّب تاني." }, 500);
    await auditOwnerAction({
      action: input.isActive ? "center_student.activate" : "center_student.deactivate",
      entityType: "student",
      entityId: id,
      details: { name: existing.name, teacher_id: existing.teacher_id },
    });
    return ownerJson({ ok: true });
  }

  const { data: existing } = await table("student_profiles")
    .select("user_id, full_name, plan")
    .eq("user_id", id)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  if (!existing) return ownerJson({ error: "الطالب مش موجود." }, 404);

  if (input.action === "note") {
    await auditOwnerAction({
      action: "student.note",
      entityType: "student_profile",
      entityId: id,
      details: { note: input.note, student_name: existing.full_name },
    });
    return ownerJson({ ok: true });
  }

  const update = {
    full_name: input.fullName,
    whatsapp: input.whatsapp || null,
    age: input.age,
    country: input.country || null,
    study_language: input.studyLanguage,
    plan: input.plan,
  };
  const { error } = await table("student_profiles")
    .update(update)
    .eq("user_id", id)
    .abortSignal(ownerTimeout());
  if (error) return ownerJson({ error: "مقدرناش نحفظ التغيير. جرّب تاني." }, 500);
  await auditOwnerAction({
    action: existing.plan !== input.plan ? "student.plan_change" : "student.update",
    entityType: "student_profile",
    entityId: id,
    details: { before: existing, after: update },
  });
  return ownerJson({ ok: true });
}
