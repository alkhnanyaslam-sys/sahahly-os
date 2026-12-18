import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { OWNER_EMAIL } from "@/lib/owner-email";

export const runtime = "nodejs";
export const maxDuration = 60;

/** أداة إدارية مؤقتة محمية بتوكن في البيئة، وتُزال بعد الاستخدام. */
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delete-teacher"),
    email: z.string().email(),
    phone: z.string().min(6).max(20),
    confirm_name: z.string().min(2),
  }),
  z.object({ action: z.literal("reset-owner-password"), password: z.string().min(12).max(100) }),
]);

const LINKED_TABLES = [
  "assistants",
  "groups",
  "students",
  "assessments",
  "submissions",
  "question_grades",
  "attendance",
  "payments",
  "whatsapp_logs",
] as const;

export async function POST(request: Request) {
  const token = process.env.ADMIN_TASK_TOKEN;
  if (!token || request.headers.get("x-admin-token") !== token) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });

  const admin = createAdminClient();

  if (parsed.data.action === "delete-teacher") {
    // الرقم بيتحفظ في قاعدة البيانات بصيغة دولية، فبنجرّب الصيغتين.
    const digits = parsed.data.phone.replace(/[^\d]/g, "").replace(/^0+/, "");
    const { data: teacher, error } = await admin
      .from("teachers")
      .select("id, name, phone")
      .or(`phone.eq.${parsed.data.phone},phone.eq.+20${digits},phone.eq.0020${digits}`)
      .maybeSingle();

    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!teacher) return Response.json({ deleted: false, note: "الصف مش موجود" });

    // حماية: لازم الاسم يطابق اللي اتأكدنا منه بالظبط
    if (teacher.name !== parsed.data.confirm_name) {
      return Response.json({ deleted: false, note: "الاسم مش مطابق", found: teacher.name }, { status: 409 });
    }

    const counts: Record<string, number> = {};
    for (const table of LINKED_TABLES) {
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq("teacher_id", teacher.id);
      counts[table] = count ?? 0;
    }

    const { error: deleteError } = await admin.from("teachers").delete().eq("id", teacher.id);
    if (deleteError) {
      return Response.json({ deleted: false, error: deleteError.message, counts }, { status: 500 });
    }

    const { error: authError } = await admin.auth.admin.deleteUser(teacher.id);

    return Response.json({
      deleted: true,
      teacher: { id: teacher.id, name: teacher.name },
      counts,
      auth_user_deleted: !authError,
      auth_error: authError?.message ?? null,
    });
  }

  // إعادة تعيين كلمة سر صاحب المنصة
  let page = 1;
  let ownerId: string | null = null;
  while (!ownerId && page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return Response.json({ error: error.message }, { status: 500 });
    const found = data.users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === OWNER_EMAIL.toLowerCase()
    );
    if (found) ownerId = found.id;
    if (data.users.length < 200) break;
    page += 1;
  }

  if (!ownerId) return Response.json({ ok: false, note: "مالقيناش حساب المالك" }, { status: 404 });

  const { error: updateError } = await admin.auth.admin.updateUserById(ownerId, {
    password: parsed.data.password,
    email_confirm: true,
  });

  if (updateError) return Response.json({ ok: false, error: updateError.message }, { status: 500 });

  return Response.json({ ok: true, owner_id: ownerId, owner_email: OWNER_EMAIL });
}
