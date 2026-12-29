import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { BILLING_PLANS_TAG } from "@/lib/live-pricing";
import { createAdminClient } from "@/lib/supabase/server";
import { guardOwnerApiActor, anyTable } from "@/lib/owner-ops";
import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import {
  cancelSubscription,
  grantSubscription,
  manualActivateSubscription,
  reviewInvoice,
} from "@/lib/billing-server";
import { BILLING_CODES } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إجراءات فوترة المالك: اعتماد/رفض طلبات تفعيل واتساب، منح/تمديد، إلغاء
 * اشتراك، إدارة الخطط، وبيانات استلام التحويل اليدوي. كل إجراء بسجل تدقيق،
 * والاعتماد شرطي على pending فمفيش تفعيل مكرر.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review"),
    invoice_id: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("grant"),
    audience: z.enum(["teacher", "student"]),
    subject_id: z.string().uuid(),
    plan_id: z.string().uuid(),
    note: z.string().trim().max(500).optional(),
    idempotency_key: z.string().trim().min(8).max(80).optional(),
  }),
  z.object({
    action: z.literal("manual_activate"),
    audience: z.enum(["teacher", "student"]),
    subject_id: z.string().uuid(),
    plan_id: z.string().uuid(),
    duration_days: z.number().int().min(1).max(1095).optional(),
    amount_received: z.number().min(0).max(1_000_000).optional(),
    note: z.string().trim().max(500).optional(),
    idempotency_key: z.string().trim().min(8).max(80).optional(),
  }),
  z.object({
    action: z.literal("revenue_adjustment"),
    operation: z.enum(["create", "update", "delete"]),
    id: z.string().uuid().optional(),
    amount: z.number().min(-1_000_000).max(1_000_000).optional(),
    reason: z.string().trim().min(1).max(300).optional(),
  }),
  z.object({
    action: z.literal("cancel_subscription"),
    subscription_id: z.string().uuid(),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("save_plan"),
    id: z.string().uuid().optional(),
    audience: z.enum(["teacher", "student"]),
    code: z.string().trim().min(2).max(31),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).optional(),
    price_amount: z.number().min(0).max(1_000_000),
    launch_price_amount: z.number().min(0).max(1_000_000).nullable().optional(),
    promo_price_amount: z.number().min(0).max(1_000_000).nullable().optional(),
    commission_amount: z.number().min(0).max(1_000_000).nullable().optional(),
    duration_days: z.number().int().min(1).max(1095),
    price_on_request: z.boolean().default(false),
    features: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
    is_active: z.boolean().default(true),
    is_public: z.boolean().default(true),
    sort_order: z.number().int().min(0).max(999).default(0),
  }),
  z.object({
    action: z.literal("save_founding_offer"),
    enabled: z.boolean(),
    ends_at: z.string().datetime().nullable(),
    student_cap: z.number().int().min(1).max(1_000_000).nullable(),
  }),
  z.object({
    action: z.literal("save_payment_details"),
    details: z.object({
      instapay: z.string().trim().max(160).optional(),
      vodafone_cash: z.string().trim().max(160).optional(),
      orange_cash: z.string().trim().max(160).optional(),
      etisalat_cash: z.string().trim().max(160).optional(),
      bank_transfer: z.string().trim().max(300).optional(),
      instructions: z.string().trim().max(1000).optional(),
    }),
  }),
]);

export async function POST(request: Request) {
  const { denied, role } = await guardOwnerApiActor(request, "payments.manage");
  if (denied) return denied;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return ownerJson({ error: "الطلب مش مظبوط. راجع البيانات وجرّب تاني." }, 400);
  const input = parsed.data;
  // الأسعار وبيانات استلام التحويل إعدادات منصة عامة ووجهة فلوس: للمالك
  // بس، زي settings.write. دور admin يدير الاعتماد/المنح/الإلغاء، لكن ما
  // يغيّرش سعرًا ولا يحوّل مدفوعات الطلاب لمحفظة تانية.
  if ((input.action === "save_plan" || input.action === "save_payment_details" || input.action === "save_founding_offer" || input.action === "revenue_adjustment") && role !== "owner") {
    return ownerJson({ error: "تغيير الأسعار وبيانات الاستلام والإيرادات للمالك بس." }, 403);
  }
  const admin = createAdminClient();

  if (input.action === "review") {
    const result = await reviewInvoice({
      invoiceId: input.invoice_id,
      action: input.decision,
      note: input.note || null,
      actor: "owner",
    });
    if (!result.invoice) return ownerJson({ error: result.error }, result.status ?? 500);
    return ownerJson({ ok: true, invoice: result.invoice });
  }

  if (input.action === "grant") {
    // الحساب لازم يكون موجود فعلًا: مدرس في teachers أو طالب منصة في student_profiles.
    const source = input.audience === "teacher" ? "teachers" : "student_profiles";
    const idColumn = input.audience === "teacher" ? "id" : "user_id";
    const { data: subject } = await anyTable(admin, source)
      .select(idColumn)
      .eq(idColumn, input.subject_id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (!subject) return ownerJson({ error: "الحساب مش موجود." }, 404);

    const result = await grantSubscription({
      audience: input.audience,
      subjectId: input.subject_id,
      planId: input.plan_id,
      note: input.note || null,
      actor: "owner",
      idempotencyKey: input.idempotency_key || null,
    });
    if (!result.subscription && !result.invoice) return ownerJson({ error: result.error }, result.status ?? 500);
    return ownerJson({ ok: true, subscription: result.subscription, invoice: result.invoice });
  }

  if (input.action === "manual_activate") {
    const source = input.audience === "teacher" ? "teachers" : "student_profiles";
    const idColumn = input.audience === "teacher" ? "id" : "user_id";
    const { data: subject } = await anyTable(admin, source)
      .select(idColumn)
      .eq(idColumn, input.subject_id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (!subject) return ownerJson({ error: "الحساب مش موجود." }, 404);
    const result = await manualActivateSubscription({
      audience: input.audience,
      subjectId: input.subject_id,
      planId: input.plan_id,
      durationDays: input.duration_days ?? null,
      amountReceived: input.amount_received ?? null,
      note: input.note || null,
      actor: "owner",
      idempotencyKey: input.idempotency_key || null,
    });
    if (!result.invoice) return ownerJson({ error: result.error }, result.status ?? 500);
    return ownerJson({ ok: true, invoice: result.invoice });
  }

  if (input.action === "revenue_adjustment") {
    // تعديل إيرادات المالك في أي وقت: بند تسوية موقّع (+/-) بسبب مكتوب،
    // وكل إنشاء/تعديل/حذف بسجل تدقيق فيه قبل وبعد. الفواتير الحقيقية
    // ما بتتعدلش، فعمولات البرومو ولقطاتها ما بتتكسرش.
    const events = anyTable(admin, "billing_events");
    if (input.operation === "create") {
      if (input.amount == null || input.amount === 0 || !input.reason) {
        return ownerJson({ error: "اكتب مبلغ التسوية وسببها." }, 400);
      }
      const { data, error } = await events
        .insert({
          actor: "owner",
          action: "revenue.adjustment",
          details: { amount: input.amount, reason: input.reason },
        })
        .select("id")
        .single();
      if (error || !data) return ownerJson({ error: "مقدرناش نسجّل بند التسوية. جرّب تاني." }, 500);
      await auditOwnerAction({
        action: "billing.revenue_adjustment.create",
        entityType: "revenue_adjustment",
        entityId: data.id,
        details: { amount: input.amount, reason: input.reason },
      });
      return ownerJson({ ok: true, id: data.id });
    }
    if (!input.id) return ownerJson({ error: "بند التسوية مش محدد." }, 400);
    const { data: existing } = await events
      .select("id, details")
      .eq("id", input.id)
      .eq("action", "revenue.adjustment")
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (!existing) return ownerJson({ error: "بند التسوية مش موجود." }, 404);
    const before = {
      amount: Number(existing.details?.amount || 0),
      reason: String(existing.details?.reason ?? ""),
    };
    if (input.operation === "delete") {
      const { error } = await events.delete().eq("id", input.id).eq("action", "revenue.adjustment");
      if (error) return ownerJson({ error: "مقدرناش نحذف بند التسوية. جرّب تاني." }, 500);
      await auditOwnerAction({
        action: "billing.revenue_adjustment.delete",
        entityType: "revenue_adjustment",
        entityId: input.id,
        details: { before },
      });
      return ownerJson({ ok: true });
    }
    if (input.amount == null || input.amount === 0 || !input.reason) {
      return ownerJson({ error: "اكتب مبلغ التسوية وسببها." }, 400);
    }
    const after = { amount: input.amount, reason: input.reason };
    const { error } = await events
      .update({ details: { ...after, updated_at: new Date().toISOString() } })
      .eq("id", input.id)
      .eq("action", "revenue.adjustment");
    if (error) return ownerJson({ error: "مقدرناش نعدّل بند التسوية. جرّب تاني." }, 500);
    await auditOwnerAction({
      action: "billing.revenue_adjustment.update",
      entityType: "revenue_adjustment",
      entityId: input.id,
      details: { before, after },
    });
    return ownerJson({ ok: true });
  }

  if (input.action === "cancel_subscription") {
    const result = await cancelSubscription({
      subscriptionId: input.subscription_id,
      note: input.note || null,
      actor: "owner",
    });
    if (!result.subscription) return ownerJson({ error: result.error }, result.status ?? 500);
    return ownerJson({ ok: true, subscription: result.subscription });
  }

  if (input.action === "save_plan") {
    if (!BILLING_CODES[input.audience].includes(input.code)) {
      return ownerJson(
        {
          error: `كود الباقة لازم يكون واحد من أكواد الفرض الحالي (${BILLING_CODES[input.audience].join(" / ")}) عشان الحدود تتطبق صح. تقدر تعمل مدد وأسعار مختلفة لنفس الكود.`,
        },
        400
      );
    }
    const payload = {
      audience: input.audience,
      code: input.code,
      name: input.name,
      description: input.description || null,
      price_amount: input.price_amount,
      launch_price_amount: input.launch_price_amount ?? null,
      promo_price_amount: input.promo_price_amount ?? null,
      commission_amount: input.commission_amount ?? null,
      currency: "EGP",
      duration_days: input.duration_days,
      price_on_request: input.price_on_request,
      features: input.features,
      is_active: input.is_active,
      is_public: input.is_public,
      sort_order: input.sort_order,
      updated_at: new Date().toISOString(),
    };
    const plans = anyTable(admin, "billing_plans");
    const { data, error } = input.id
      ? await plans.update(payload).eq("id", input.id).select("id").maybeSingle()
      : await plans.insert(payload).select("id").single();
    if (error || !data) {
      const duplicate = error?.code === "23505";
      return ownerJson(
        {
          error: duplicate
            ? "فيه خطة بنفس الكود والمدة بالفعل. عدّل الموجودة أو غيّر المدة."
            : "مقدرناش نحفظ الخطة. جرّب تاني.",
        },
        duplicate ? 409 : 500
      );
    }
    // أي تغيير سعر يسمع فورًا في كل الشاشات: إبطال كاش الأسعار الحية.
    revalidateTag(BILLING_PLANS_TAG);
    revalidatePath("/", "layout");
    await auditOwnerAction({
      action: input.id ? "billing.plan.update" : "billing.plan.create",
      entityType: "billing_plan",
      entityId: data.id,
      details: {
        audience: input.audience,
        code: input.code,
        name: input.name,
        price_amount: input.price_amount,
        duration_days: input.duration_days,
        is_active: input.is_active,
      },
    });
    return ownerJson({ ok: true, id: data.id });
  }

  if (input.action === "save_founding_offer") {
    const { error } = await anyTable(admin, "platform_settings")
      .update({
        founding_offer_enabled: input.enabled,
        founding_offer_ends_at: input.ends_at,
        founding_offer_student_cap: input.student_cap,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .abortSignal(ownerTimeout());
    if (error) return ownerJson({ error: "مقدرناش نحفظ عرض التأسيس. جرّب تاني." }, 500);
    revalidateTag(BILLING_PLANS_TAG);
    revalidatePath("/", "layout");
    await auditOwnerAction({
      action: "billing.founding_offer.update",
      entityType: "platform_settings",
      entityId: "1",
      details: { enabled: input.enabled, ends_at: input.ends_at, student_cap: input.student_cap },
    });
    return ownerJson({ ok: true });
  }

  // save_payment_details
  const details = Object.fromEntries(
    Object.entries(input.details).filter(([, value]) => value && value.trim())
  );
  const { error } = await anyTable(admin, "platform_settings")
    .update({ billing_payment_details: details, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .abortSignal(ownerTimeout());
  if (error) return ownerJson({ error: "مقدرناش نحفظ بيانات الاستلام. جرّب تاني." }, 500);
  await auditOwnerAction({
    action: "billing.payment_details.update",
    entityType: "platform_settings",
    entityId: "1",
    details: { fields: Object.keys(details) },
  });
  return ownerJson({ ok: true });
}
