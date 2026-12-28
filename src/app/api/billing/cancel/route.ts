import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { BILLING_HEADERS, resolveBillingActor, sameOrigin } from "@/lib/billing-actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ invoice_id: z.string().uuid() });

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: BILLING_HEADERS });
}

/** إلغاء المستخدم لطلب تفعيله المعلّق بس — المعتمد ما بيتلغيش من هنا. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  const actor = await resolveBillingActor();
  if (!actor) return fail("سجّل دخولك الأول.", 401);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("الطلب مش مظبوط.", 400);

  const admin = createAdminClient();
  // eslint-disable-next-line
  const invoices = admin.from("billing_invoices") as any;
  const { data, error } = await invoices
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", parsed.data.invoice_id)
    .eq("audience", actor.audience)
    .eq("subject_id", actor.subjectId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) return fail("مقدرناش نلغي الطلب. جرّب تاني.", 500);
  if (!data) return fail("الطلب مش موجود أو اتراجع بالفعل.", 409);

  // سجل الحدث best-effort: منشئ استعلام PostgREST thenable بلا .catch،
  // فـ.catch عليه كانت بترمي بعد ما الإلغاء يتنفذ وترجع 500 للمستخدم
  // رغم إن طلبه اتلغى فعلًا (اتشاف حيًا 28 ديسمبر).
  try {
    // eslint-disable-next-line
    await (admin.from("billing_events") as any).insert({
      actor: `${actor.audience}:${actor.subjectId}`,
      action: "invoice.cancelled_by_user",
      audience: actor.audience,
      subject_id: actor.subjectId,
      invoice_id: data.id,
      details: {},
    });
  } catch {
    // الإلغاء نفسه تم؛ غياب سطر السجل ما يقلبش النتيجة خطأ.
  }

  return NextResponse.json({ ok: true }, { headers: BILLING_HEADERS });
}
