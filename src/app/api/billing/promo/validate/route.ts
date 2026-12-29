import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import { BILLING_HEADERS, resolveBillingActor, sameOrigin } from "@/lib/billing-actor";
import {
  checkStudentPromoEligibility,
  promoSettingsForCode,
  resolvePromoCode,
  studentPromoRejection,
} from "@/lib/growth-server";
import { billingPlans } from "@/lib/billing-server";
import { planKeyForPlan, resolvePromoTerms } from "@/lib/growth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  promo_code: z.string().trim().min(1).max(24),
});

function fail(message: string, status: number, reason?: string) {
  return NextResponse.json(
    reason ? { error: message, reason } : { error: message },
    { status, headers: BILLING_HEADERS }
  );
}

/**
 * تحقق برومو المدرس وقت تفعيل باقة الطالب بس: بيرجع السعر النهائي
 * لكل باقة بهذا الكود تحديدًا (مخصص لصاحبه أو افتراضي عالمي) عشان
 * الواجهة تعرضه فورًا بدل العالمي، ومن غير أي بيانات عمولة.
 * الخصم مرة واحدة على أول دفع فقط، فالتحقق نفسه بيرفض طالب دفع
 * قبل كده أو عنده طلب معلّق بالبرومو، وكود موقوف/خارج نافذته/وصل
 * حد استخدامه بيترفض هنا وفي تسجيل الطلب بنفس الفحص الخادمي.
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

  const eligibility = await checkStudentPromoEligibility(actor.subjectId);
  if (!eligibility.eligible) {
    const rejection = studentPromoRejection(eligibility.reason);
    return fail(rejection.error, rejection.status, eligibility.reason);
  }

  const [{ plans }, settings] = await Promise.all([
    billingPlans("student", { subjectId: actor.subjectId }),
    promoSettingsForCode(promo),
  ]);
  const seen = new Set<string>();
  const prices = plans.flatMap((plan) => {
    const planKey = planKeyForPlan(plan.code, plan.duration_days);
    if (!planKey || plan.price_amount <= 0 || seen.has(planKey)) return [];
    seen.add(planKey);
    const terms = resolvePromoTerms(
      plan,
      settings.find((setting) => setting.plan_key === planKey) ?? null
    );
    return [{
      plan_key: planKey,
      plan_code: plan.code,
      duration_days: plan.duration_days,
      list_amount: terms.listAmount,
      discount_amount: terms.discountAmount,
      final_amount: terms.finalAmount,
      customized: terms.customized,
    }];
  });

  return NextResponse.json(
    { ok: true, code: promo.code, prices },
    { headers: BILLING_HEADERS }
  );
}
