import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { teacherPlanFor } from "@/lib/teacher-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إدارة مساعدي المدرس وصلاحياتهم: المدرس صاحب الحساب فقط
 * (assistants.manage)، وكل عملية مقيدة بـ teacher_id الخاص بجلسته.
 * المساعد يدخل بإيميله المسجل هنا، ودوره يحدد صلاحياته في الخادم.
 */
const roleSchema = z.enum(["admin", "grader", "receptionist"]);
const createSchema = z.object({
  name: z.string().trim().min(2, "اكتب اسم المساعد.").max(80),
  email: z.string().trim().toLowerCase().email("اكتب إيميل صحيح."),
  role: roleSchema,
});
const updateSchema = z.object({
  id: z.string().uuid(),
  role: roleSchema,
});
const deleteSchema = z.object({ id: z.string().uuid() });

export async function POST(request: Request) {
  try {
    const auth = await requireApiAuth("assistants.manage");
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    if (auth.email && parsed.data.email === auth.email.toLowerCase()) {
      return Response.json({ error: "ده إيميلك إنت — المساعد لازم يكون حساب تاني." }, { status: 400 });
    }
    const admin = createAdminClient();
    // حد المساعدين من الباقة الفعلية (البداية مساعد واحد، والاحتراف
    // والسنتر بلا حد) — نفس الرقم اللي على صفحة الأسعار.
    const { limits } = await teacherPlanFor(auth.teacherId);
    if (limits.maxAssistants !== null) {
      const { count, error: countError } = await admin
        .from("assistants")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", auth.teacherId);
      if (countError) {
        return Response.json({ error: "مقدرناش نتأكد من عدد المساعدين. جرّب تاني." }, { status: 500 });
      }
      if ((count ?? 0) >= limits.maxAssistants) {
        return Response.json(
          {
            error: `وصلت لحد باقتك: ${limits.maxAssistants} مساعد. لو محتاج أكتر، رقّي الباقة من صفحة الأسعار أو كلّمنا على واتساب.`,
          },
          { status: 403 }
        );
      }
    }
    const { data, error } = await admin
      .from("assistants")
      .insert({
        teacher_id: auth.teacherId,
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
      })
      .select("id, name, email, role, created_at")
      .single();
    if (error) {
      const duplicate = error.code === "23505";
      return Response.json(
        { error: duplicate ? "الإيميل ده مسجل كمساعد قبل كده." : "مقدرناش نضيف المساعد. جرّب تاني." },
        { status: duplicate ? 409 : 500 }
      );
    }
    return Response.json({ assistant: data });
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) return authResponse;
    return Response.json({ error: "مقدرناش نضيف المساعد. جرّب تاني." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireApiAuth("assistants.manage");
    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("assistants")
      .update({ role: parsed.data.role })
      .eq("id", parsed.data.id)
      .eq("teacher_id", auth.teacherId)
      .select("id, name, email, role, created_at")
      .maybeSingle();
    if (error || !data) {
      return Response.json({ error: "مقدرناش نغيّر صلاحية المساعد." }, { status: 500 });
    }
    return Response.json({ assistant: data });
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) return authResponse;
    return Response.json({ error: "مقدرناش نغيّر صلاحية المساعد." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireApiAuth("assistants.manage");
    const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }
    const admin = createAdminClient();
    const { error } = await admin
      .from("assistants")
      .delete()
      .eq("id", parsed.data.id)
      .eq("teacher_id", auth.teacherId);
    if (error) {
      return Response.json({ error: "مقدرناش نشيل المساعد. جرّب تاني." }, { status: 500 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) return authResponse;
    return Response.json({ error: "مقدرناش نشيل المساعد. جرّب تاني." }, { status: 500 });
  }
}
