import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import { BILLING_HEADERS, resolveBillingActor, sameOrigin } from "@/lib/billing-actor";
import { resolvePromoCode } from "@/lib/growth-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  promo_code: z.string().trim().min(1).max(24),
});

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: BILLING_HEADERS });
}

/**
 * تحقق برومو المدرس وقت تفعيل باقة الطالب بس: بيرجع نسبة الخصم
 * عشان الواجهة تعرض السعر قبل/الخصم/النهائي، والحساب النهائي
 * والعمولة بيتحسبوا خادميًا عند تسجيل طلب التفعيل نفسه.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  const actor = await resolveBillingActor();
  if (!actor) return fail("سجّل دخولك الأول.", 401);
  if (actor.audience !== "student") {
    return fail("البرومو كود للطالب وقت تفعيل باقته بس.", 403);
  }

  if (!(await allowRequest("billing-promo-validate", actor.subjectId, 3600, 30))) {
    return fail("محاولات كتير في وقت قصير. جرّب بعد شوية.", 429);
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(firstZodError(parsed.error, "اكتب الكود الأول."), 400);

  const promo = await resolvePromoCode(parsed.data.promo_code);
  if (!promo) {
    return fail("الكود ده مش صحيح أو مش شغال. راجعه وجرّب تاني، والسعر زي ما هو.", 400);
  }

  return NextResponse.json(
    { ok: true, code: promo.code, discount_percent: promo.student_discount_percent },
    { headers: BILLING_HEADERS }
  );
}
