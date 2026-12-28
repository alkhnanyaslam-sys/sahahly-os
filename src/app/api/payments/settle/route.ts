import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, paymentDecisionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 30;

/** تأكيد استلام المبلغ، أو إلغاء الطلب. الحالة نفسها هي مصدر الحقيقة للشارة. */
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

  const parsed = paymentDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { payment_id, action, reason } = parsed.data;
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const { data: row } = await admin
    .from("payments")
    .select("id, status, requested_at")
    .eq("id", payment_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{ id: string; status: "paid" | "partial" | "unpaid"; requested_at: string | null }>();

  if (!row) {
    return Response.json({ error: "مفيش طلب بالبيانات دي." }, { status: 404 });
  }

  // التأكيد/الإلغاء على طلب تحويل قائم بس: تأكيد مبلغ ما اتطلبش، أو إلغاء
  // دفعة مؤكدة، أو ضغط متكرر بيغيّر تاريخ الدفع — كلها انتقالات مرفوضة.
  if (!row.requested_at) {
    return Response.json(
      { error: row.status === "paid" ? "الدفعة دي مؤكدة خلاص." : "مفيش طلب تحويل قائم على الدفعة دي." },
      { status: 409 }
    );
  }

  const patch =
    action === "settle"
      ? { status: "paid" as const, paid_at: now, settled_at: now, decision_note: null, requested_at: null, requested_note: null }
      : {
          requested_at: null,
          requested_note: null,
          proof_path: null,
          proof_mime: null,
          proof_size: null,
          proof_uploaded_at: null,
          settled_at: null,
          status: "unpaid" as const,
          paid_at: null,
          decision_note: reason ?? null,
        };

  const { data: updatedRows, error } = await admin
    .from("payments")
    .update(patch)
    .eq("id", payment_id)
    .eq("teacher_id", auth.teacherId)
    .eq("status", row.status)
    .not("requested_at", "is", null)
    .select("id");

  if (!error && (!updatedRows || updatedRows.length === 0)) {
    return Response.json({ error: "حالة الدفعة اتغيرت قبل ما ننفذ. حدّث الصفحة وشوف حالتها." }, { status: 409 });
  }

  if (error) {
    return Response.json(
      { error: action === "settle" ? "مقدرناش نأكد الاستلام." : "مقدرناش نلغي الطلب." },
      { status: 500 }
    );
  }

  return Response.json({ ok: true, action, payment_id }, { status: 200 });
}
