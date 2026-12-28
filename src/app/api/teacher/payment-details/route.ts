import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

const schema = z.object({
  payment_number: z
    .string()
    .trim()
    .max(24, "الرقم طويل.")
    .refine((value) => value === "" || /^[0-9+\s-]{6,24}$/.test(value), "الرقم لازم يكون أرقام فقط."),
  payment_wallet: z.string().trim().max(60, "اسم المحفظة طويل."),
});

/** بيانات التحويل الخاصة بالمدرس: تظهر للطالب في صفحة مدفوعاته فقط. */
export async function POST(request: Request) {
  let auth;
  try {
    // وجهة فلوس المدرس: صاحب الحساب بس (billing.manage)، مش أي مساعد
    // عنده payments.manage لتسجيل السداد — عشان مساعد ما يحوّلش مدفوعات
    // الطلاب لمحفظته.
    auth = await requireApiAuth("billing.manage");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const number = parsed.data.payment_number.replace(/[\s-]/g, "");
  const wallet = parsed.data.payment_wallet;

  const admin = createAdminClient();
  const { error } = await admin
    .from("teachers")
    .update({
      payment_number: number.length ? number : null,
      payment_wallet: wallet.length ? wallet : null,
    })
    .eq("id", auth.teacherId);

  if (error) {
    return Response.json({ error: "مقدرناش نحفظ بيانات التحويل. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, payment_number: number || null, payment_wallet: wallet || null });
}
