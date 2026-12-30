import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import { BILLING_HEADERS, resolveBillingActor, sameOrigin } from "@/lib/billing-actor";
import { createPaymentRequest } from "@/lib/billing-server";
import { PAYMENT_METHODS, planPriceLabel, type BillingPlan } from "@/lib/billing";
import { activationRequestHref } from "@/lib/wa-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  plan_id: z.string().uuid("الخطة مش موجودة."),
  method: z.enum(PAYMENT_METHODS).default("whatsapp"),
  payer_reference: z.string().trim().max(120).optional(),
  transfer_reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  idempotency_key: z.string().trim().min(8).max(80).optional(),
  promo_code: z.string().trim().max(24).optional(),
});

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: BILLING_HEADERS });
}

/**
 * تسجيل طلب تفعيل عبر واتساب: الطلب بيتسجل pending في النظام الأول،
 * وبعدين المستخدم بيفتح واتساب المنصة برسالة جاهزة فيها رقم الطلب.
 * مفيش دفع على الموقع؛ التفعيل بيحصل بس بعد اعتماد المالك من لوحته.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  const actor = await resolveBillingActor();
  if (!actor) return fail("سجّل دخولك الأول عشان تطلب التفعيل.", 401);

  if (!(await allowRequest("billing-request", actor.subjectId, 3600, 10))) {
    return fail("طلبات كتير في وقت قصير. جرّب بعد شوية.", 429);
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(firstZodError(parsed.error, "الطلب مش مظبوط."), 400);

  const result = await createPaymentRequest({
    audience: actor.audience,
    subjectId: actor.subjectId,
    planId: parsed.data.plan_id,
    method: parsed.data.method,
    payerReference: parsed.data.payer_reference || null,
    transferReference: parsed.data.transfer_reference || null,
    note: parsed.data.note || null,
    idempotencyKey: parsed.data.idempotency_key || null,
    promoCode: parsed.data.promo_code || null,
  });
  if (!result.invoice) return fail(result.error ?? "مقدرناش نسجّل الطلب.", result.status ?? 500);

  const invoice = result.invoice;
  const whatsappHref = activationRequestHref({
    kind: actor.audience,
    name: actor.name,
    email: actor.email,
    planName: invoice.plan_name,
    priceLabel: planPriceLabel({
      price_amount: invoice.amount,
      duration_days: invoice.duration_days,
      price_on_request: false,
    } as BillingPlan),
    invoiceNumber: invoice.invoice_number,
    extraLine: actor.audience === "teacher" && invoice.plan_code === "pro" ? "وعايز تفعيل قسم الفيديو مع الباقة الاحترافية." : undefined,
  });

  return NextResponse.json(
    { ok: true, invoice, whatsapp_href: whatsappHref },
    { status: 201, headers: BILLING_HEADERS }
  );
}
