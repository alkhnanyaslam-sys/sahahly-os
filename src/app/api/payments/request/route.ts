import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, paymentRequestSchema } from "@/lib/validation";
import { tail9 } from "@/lib/phones";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * طلب دفع شهري: المدرس يحدد المبلغ والملاحظة، والحالة تفضل "غير مدفوع"
 * لحد ما الطالب يحوّل ويرفع الإثبات والمدرس يأكد الاستلام.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("payments.manage");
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

  const parsed = paymentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_id, month, amount, note } = parsed.data;
  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, student_phone, parent_phone, portal_user_id")
    .eq("id", student_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{
      id: string;
      student_phone: string | null;
      parent_phone: string | null;
      portal_user_id: string | null;
    }>();

  if (studentError) {
    return Response.json({ error: "مقدرناش نتأكد من الطالب." }, { status: 500 });
  }
  if (!student) {
    return Response.json({ error: "مفيش طالب بالبيانات دي." }, { status: 404 });
  }

  // الربط الصريح أولًا، وبعده مطابقة الرقم: رقم الطالب أو رقم ولي الأمر.
  const wanted = new Set(
    [tail9(student.student_phone), tail9(student.parent_phone)].filter(Boolean) as string[]
  );
  let portalUserId: string | null = student.portal_user_id ?? null;
  if (!portalUserId && wanted.size) {
    const { data: profiles } = await admin
      .from("student_profiles")
      .select("user_id, whatsapp");
    for (const profile of profiles ?? []) {
      const tail = tail9(profile.whatsapp as string | null);
      if (tail && wanted.has(tail)) {
        portalUserId = profile.user_id as string;
        break;
      }
    }
  }

  const { data: existing } = await admin
    .from("payments")
    .select("id, status")
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student_id)
    .eq("month", month)
    .maybeSingle<{ id: string; status: string }>();

  if (existing?.status === "paid") {
    return Response.json(
      { error: "الاشتراك مسجل مدفوع بالفعل لهذا الشهر." },
      { status: 409 }
    );
  }

  const requestFields = {
    amount,
    status: "unpaid" as const,
    paid_at: null,
    requested_at: new Date().toISOString(),
    requested_note: note && note.length > 0 ? note : null,
    portal_user_id: portalUserId,
    proof_path: null,
    proof_mime: null,
    proof_size: null,
    proof_uploaded_at: null,
    settled_at: null,
  };

  if (existing) {
    const { error } = await admin
      .from("payments")
      .update(requestFields)
      .eq("id", existing.id)
      .eq("teacher_id", auth.teacherId);
    if (error) {
      return Response.json({ error: "مقدرناش نبعت طلب الدفع. جرّب تاني." }, { status: 500 });
    }
    return Response.json(
      { ok: true, payment_id: existing.id, portal_linked: Boolean(portalUserId) },
      { status: 200 }
    );
  }

  const { data: created, error } = await admin
    .from("payments")
    .insert({ teacher_id: auth.teacherId, student_id, month, ...requestFields })
    .select("id")
    .single<{ id: string }>();

  if (error || !created) {
    return Response.json({ error: "مقدرناش نبعت طلب الدفع. جرّب تاني." }, { status: 500 });
  }

  return Response.json(
    { ok: true, payment_id: created.id, portal_linked: Boolean(portalUserId) },
    { status: 201 }
  );
}
