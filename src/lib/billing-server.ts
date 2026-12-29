import { createAdminClient } from "@/lib/supabase/server";
import { auditOwnerAction } from "@/lib/owner-center";
import { FOUNDING_OFFER, type FoundingOffer } from "@/lib/pricing";
import {
  cancelUnpaidCommissionsForStudent,
  checkStudentPromoEligibility,
  promoSettingsForCode,
  recordAttribution,
  recordCommission,
  resolvePromoCode,
  studentPromoRejection,
} from "@/lib/growth-server";
import { resolvePromoTerms, snapshotPromoTerms } from "@/lib/growth";
import { freeReactivationRejection } from "@/lib/free-plan-core";
import {
  BILLING_CODES,
  fallbackPlans,
  nextPeriod,
  purchasable,
  type BillingAudience,
  type BillingInvoice,
  type BillingPlan,
  type BillingSubscription,
  type PaymentDetails,
  type PaymentMethod,
} from "@/lib/billing";

/**
 * فوترة المنصة على السيرفر: قراءات بتفشل بهدوء (لو الترحيل لسه ما اتطبقش
 * الصفحات تعرض خطط pricing.ts الاحتياطية بدل ما تقع)، وكتابات صارمة:
 * السعر دايمًا من صف الخطة على السيرفر، والاعتماد شرطي على حالة pending
 * فمستحيل اعتماد مكرر يمدّد الاشتراك مرتين.
 */

// eslint-disable-next-line
type AnyTable = any;

function table(name: string): AnyTable {
  // جداول billing_* أحدث من أنواع Database المولّدة.
  return createAdminClient().from(name) as AnyTable;
}

const PLAN_COLUMNS =
  "id, audience, code, name, description, price_amount, launch_price_amount, promo_price_amount, commission_amount, currency, duration_days, price_on_request, features, is_active, is_public, sort_order";
const PLAN_COLUMNS_LEGACY =
  "id, audience, code, name, description, price_amount, currency, duration_days, price_on_request, features, is_active, is_public, sort_order";
const SUB_COLUMNS =
  "id, audience, subject_id, plan_id, plan_code, status, starts_at, ends_at, source, note, created_at, updated_at";
const INVOICE_COLUMNS =
  "id, invoice_number, subscription_id, audience, subject_id, plan_id, plan_code, plan_name, duration_days, amount, currency, status, method, payer_reference, transfer_reference, note, proof_path, proof_mime, proof_uploaded_at, period_starts_at, period_ends_at, reviewed_by, reviewed_at, review_note, created_at";
// أعمدة البرومو من ترحيل 053 — القراءة بتجربها وترجع للقديمة لو الترحيل
// لسه ما اتطبقش، فالنشر قبل الترحيل ما يكسرش الفوترة.
const INVOICE_COLUMNS_GROWTH =
  "id, invoice_number, subscription_id, audience, subject_id, plan_id, plan_code, plan_name, duration_days, amount, currency, status, method, payer_reference, transfer_reference, note, proof_path, proof_mime, proof_uploaded_at, list_amount, discount_amount, promo_code, referral_teacher_id, price_kind, founding_lock_until, founding_claim, commission_amount, period_starts_at, period_ends_at, reviewed_by, reviewed_at, review_note, created_at";
// لقطة شروط برومو المدرس الموسعة من هجرة 081 — قبلها بنرجع لأعمدة
// النمو السابقة فالنشر قبل الهجرة ما يكسرش قراءة الفواتير.
const INVOICE_COLUMNS_PROMO_SETTINGS =
  "id, invoice_number, subscription_id, audience, subject_id, plan_id, plan_code, plan_name, duration_days, amount, currency, status, method, payer_reference, transfer_reference, note, proof_path, proof_mime, proof_uploaded_at, list_amount, discount_amount, promo_code, referral_teacher_id, price_kind, founding_lock_until, founding_claim, commission_amount, promo_discount_kind, promo_discount_value, commission_kind, commission_value, period_starts_at, period_ends_at, reviewed_by, reviewed_at, review_note, created_at";

function normalizePlan(row: Record<string, unknown>): BillingPlan {
  return {
    id: (row.id as string) ?? null,
    audience: row.audience as BillingAudience,
    code: String(row.code),
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    price_amount: Number(row.price_amount || 0),
    launch_price_amount: row.launch_price_amount == null ? null : Number(row.launch_price_amount),
    promo_price_amount: row.promo_price_amount == null ? null : Number(row.promo_price_amount),
    commission_amount: row.commission_amount == null ? null : Number(row.commission_amount),
    currency: String(row.currency || "EGP"),
    duration_days: Number(row.duration_days || 30),
    price_on_request: row.price_on_request === true,
    features: Array.isArray(row.features)
      ? (row.features as unknown[]).filter((f): f is string => typeof f === "string")
      : [],
    is_active: row.is_active !== false,
    is_public: row.is_public !== false,
    sort_order: Number(row.sort_order || 0),
  };
}

export async function foundingOffer(): Promise<FoundingOffer> {
  const fallback: FoundingOffer = {
    enabled: FOUNDING_OFFER.enabled,
    endsAt: FOUNDING_OFFER.endsAt,
    studentCap: FOUNDING_OFFER.studentCap,
    claimed: 0,
    active: Date.parse(FOUNDING_OFFER.endsAt) > Date.now(),
    remaining: FOUNDING_OFFER.studentCap,
  };
  try {
    const [settings, claimed] = await Promise.all([
      table("platform_settings")
        .select("founding_offer_enabled, founding_offer_ends_at, founding_offer_student_cap")
        .eq("id", 1)
        .abortSignal(AbortSignal.timeout(5000))
        .maybeSingle(),
      table("founding_offer_claims")
        .select("subject_id", { count: "exact", head: true })
        .abortSignal(AbortSignal.timeout(5000)),
    ]);
    if (settings.error) return fallback;
    const enabled = settings.data?.founding_offer_enabled !== false;
    const endsAt = settings.data?.founding_offer_ends_at
      ? String(settings.data.founding_offer_ends_at)
      : fallback.endsAt;
    const studentCap = settings.data?.founding_offer_student_cap != null
      ? Number(settings.data.founding_offer_student_cap)
      : fallback.studentCap;
    const claimedCount = claimed.count ?? 0;
    const active = enabled
      && (!endsAt || Date.parse(endsAt) > Date.now())
      && (studentCap == null || claimedCount < studentCap);
    return {
      enabled, endsAt, studentCap, claimed: claimedCount, active,
      remaining: studentCap == null ? null : Math.max(0, studentCap - claimedCount),
    };
  } catch {
    return fallback;
  }
}

interface StudentPricingContext {
  offer: FoundingOffer;
  priorPaid: number;
  foundingLockUntil: string | null;
}

async function studentPricingContext(subjectId?: string): Promise<StudentPricingContext> {
  const offer = await foundingOffer();
  if (!subjectId) return { offer, priorPaid: 0, foundingLockUntil: null };
  try {
    const [paid, lock] = await Promise.all([
      table("billing_invoices")
        .select("id", { count: "exact", head: true })
        .eq("audience", "student")
        .eq("subject_id", subjectId)
        .eq("status", "paid")
        .gt("amount", 0)
        .abortSignal(AbortSignal.timeout(5000)),
      table("billing_invoices")
        .select("founding_lock_until")
        .eq("audience", "student")
        .eq("subject_id", subjectId)
        .eq("status", "paid")
        .not("founding_lock_until", "is", null)
        .order("founding_lock_until", { ascending: false })
        .limit(1)
        .abortSignal(AbortSignal.timeout(5000))
        .maybeSingle(),
    ]);
    return {
      offer,
      priorPaid: paid.count ?? 0,
      foundingLockUntil: lock.data?.founding_lock_until
        ? String(lock.data.founding_lock_until)
        : null,
    };
  } catch {
    return { offer, priorPaid: 0, foundingLockUntil: null };
  }
}

function priceStudentPlan(
  plan: BillingPlan,
  context: StudentPricingContext,
  withPromo: boolean
): { amount: number; kind: NonNullable<BillingPlan["price_kind"]> } {
  if (withPromo && context.priorPaid === 0 && plan.promo_price_amount != null) {
    return { amount: plan.promo_price_amount, kind: "promo" };
  }
  if (
    plan.code === "smart" && plan.duration_days <= 31
    && context.foundingLockUntil
    && Date.parse(context.foundingLockUntil) > Date.now()
  ) {
    return { amount: plan.launch_price_amount ?? FOUNDING_OFFER.foundingRenewalSmart, kind: "founding_renewal" };
  }
  if (context.offer.active && plan.launch_price_amount != null) {
    return { amount: plan.launch_price_amount, kind: "launch" };
  }
  return { amount: plan.price_amount, kind: "list" };
}

/** خطط الجمهور من القاعدة، أو الاحتياطية من pricing.ts لو الجدول فاضي/غايب. */
export async function billingPlans(
  audience: BillingAudience,
  options: { includeInactive?: boolean; subjectId?: string } = {}
): Promise<{ plans: BillingPlan[]; fromDb: boolean }> {
  const decorate = async (plans: BillingPlan[]) => {
    if (audience !== "student") return plans;
    const context = await studentPricingContext(options.subjectId);
    return plans.map((plan) => {
      const priced = priceStudentPlan(plan, context, false);
      return {
        ...plan,
        effective_amount: priced.amount,
        price_kind: priced.kind,
        founding_offer: context.offer,
        founding_lock_until: context.foundingLockUntil,
      };
    });
  };
  try {
    let query = table("billing_plans")
      .select(PLAN_COLUMNS)
      .eq("audience", audience)
      .order("sort_order", { ascending: true })
      .abortSignal(AbortSignal.timeout(5000));
    if (!options.includeInactive) query = query.eq("is_active", true).eq("is_public", true);
    let { data, error } = await query;
    if (error) {
      let legacy = table("billing_plans")
        .select(PLAN_COLUMNS_LEGACY)
        .eq("audience", audience)
        .order("sort_order", { ascending: true })
        .abortSignal(AbortSignal.timeout(5000));
      if (!options.includeInactive) legacy = legacy.eq("is_active", true).eq("is_public", true);
      const retry = await legacy;
      data = retry.data;
      error = retry.error;
    }
    if (error || !data?.length) return { plans: await decorate(fallbackPlans(audience)), fromDb: false };
    return { plans: await decorate((data as Record<string, unknown>[]).map(normalizePlan)), fromDb: true };
  } catch {
    return { plans: await decorate(fallbackPlans(audience)), fromDb: false };
  }
}

export async function paymentDetails(): Promise<PaymentDetails> {
  try {
    const { data, error } = await table("platform_settings")
      .select("billing_payment_details")
      .eq("id", 1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (error || !data) return {};
    const raw = data.billing_payment_details;
    return raw && typeof raw === "object" ? (raw as PaymentDetails) : {};
  } catch {
    return {};
  }
}

export async function currentSubscription(
  audience: BillingAudience,
  subjectId: string
): Promise<BillingSubscription | null> {
  try {
    const { data, error } = await table("billing_subscriptions")
      .select(SUB_COLUMNS)
      .eq("audience", audience)
      .eq("subject_id", subjectId)
      .order("created_at", { ascending: false })
      .limit(1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (error || !data) return null;
    return data as BillingSubscription;
  } catch {
    return null;
  }
}

export async function subjectInvoices(
  audience: BillingAudience,
  subjectId: string,
  limit = 20
): Promise<BillingInvoice[]> {
  try {
    for (const columns of [INVOICE_COLUMNS_PROMO_SETTINGS, INVOICE_COLUMNS_GROWTH, INVOICE_COLUMNS]) {
      const { data, error } = await table("billing_invoices")
        .select(columns)
        .eq("audience", audience)
        .eq("subject_id", subjectId)
        .order("created_at", { ascending: false })
        .limit(limit)
        .abortSignal(AbortSignal.timeout(5000));
      if (!error && data) return data as BillingInvoice[];
    }
    return [];
  } catch {
    return [];
  }
}

async function logEvent(input: {
  actor: string;
  action: string;
  audience?: BillingAudience | null;
  subjectId?: string | null;
  invoiceId?: string | null;
  subscriptionId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await table("billing_events").insert({
      actor: input.actor,
      action: input.action,
      audience: input.audience ?? null,
      subject_id: input.subjectId ?? null,
      invoice_id: input.invoiceId ?? null,
      subscription_id: input.subscriptionId ?? null,
      details: input.details ?? {},
    });
  } catch {
    // سجل الفوترة مهم لكنه ما يعطّلش العملية نفسها؛ admin_audit_log بيكتب كمان.
  }
}

/**
 * مزامنة الاستحقاق مع الفرض الحالي من غير ما نغيّر منطقه:
 * مدرس: teachers.plan + subscription_status + account_entitlements.
 * طالب منصة: student_profiles.plan.
 */
async function syncEntitlement(
  audience: BillingAudience,
  subjectId: string,
  planCode: string,
  endsAt: Date | null,
  active: boolean
): Promise<boolean> {
  const admin = createAdminClient();
  if (audience === "student") {
    const { data, error } = await table("student_profiles")
      .update({ plan: active ? planCode : "free" })
      .eq("user_id", subjectId)
      .select("user_id")
      .maybeSingle();
    return !error && Boolean(data);
  }
  const { data: teacher, error: teacherError } = await table("teachers")
    .update(
      active
        ? { plan: planCode, subscription_status: "active" }
        : { subscription_status: "expired" }
    )
    .eq("id", subjectId)
    .select("id")
    .maybeSingle();
  if (teacherError || !teacher) return false;

  const entitlements = admin.from("account_entitlements") as AnyTable;
  const { data: existing, error: readError } = await entitlements
    .select("id, full_access, ends_at")
    .eq("kind", "teacher")
    .eq("subject_id", subjectId)
    .maybeSingle();
  if (readError) return false;
  const payload = {
    kind: "teacher",
    subject_id: subjectId,
    status: active ? "active" : "stopped",
    ends_at: active && endsAt ? endsAt.toISOString() : (existing?.ends_at ?? null),
    granted_by: "billing",
    updated_at: new Date().toISOString(),
  };
  const { error: writeError } = existing
    ? await entitlements.update(payload).eq("id", existing.id)
    : await entitlements.insert({ ...payload, created_at: new Date().toISOString() });
  return !writeError;
}

/** إنشاء/تمديد الاشتراك النشط للحساب وإرجاعه مع الفترة. */
async function activateSubscription(input: {
  audience: BillingAudience;
  subjectId: string;
  planId: string | null;
  planCode: string;
  durationDays: number;
  source: "manual_payment" | "owner_grant";
  note?: string | null;
}): Promise<
  | { subscription: BillingSubscription; startsAt: Date; endsAt: Date; revert: () => Promise<void> }
  | { error: string }
> {
  // اعتمادان/منحان متزامنان لنفس الحساب: التمديد شرطي على ends_at اللي
  // اتقرأ (CAS) والإنشاء محمي بقيد اشتراك نشط واحد، فالخاسر في السباق
  // يعيد القراءة ويمدّد من النهاية الجديدة بدل ما يكتب فوق تمديد غيره
  // ويضيّع فترة مدفوعة، أو يفشل باعتماد صحيح.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: existing, error: readError } = await table("billing_subscriptions")
      .select(SUB_COLUMNS)
      .eq("audience", input.audience)
      .eq("subject_id", input.subjectId)
      .eq("status", "active")
      .maybeSingle();
    if (readError) return { error: "مقدرناش نفعّل الاشتراك. جرّب تاني." };

    const { startsAt, endsAt } = nextPeriod(existing?.ends_at, input.durationDays);
    const now = new Date().toISOString();

    if (existing) {
      let update = table("billing_subscriptions")
        .update({
          plan_id: input.planId ?? existing.plan_id,
          plan_code: input.planCode,
          ends_at: endsAt.toISOString(),
          source: input.source,
          note: input.note ?? existing.note,
          updated_at: now,
        })
        .eq("id", existing.id)
        .eq("status", "active");
      update = existing.ends_at
        ? update.eq("ends_at", existing.ends_at)
        : update.is("ends_at", null);
      const { data, error } = await update.select(SUB_COLUMNS).maybeSingle();
      if (error) return { error: "مقدرناش نفعّل الاشتراك. جرّب تاني." };
      if (!data) continue; // سباق: النهاية اتغيرت، أعد القراءة والتمديد منها.
      // تراجع تعويضي شرطي على نهايتنا إحنا: لو خطوة لاحقة فشلت نرجّع
      // الاشتراك لحالته قبل التمديد، من غير ما نمسح تمديدًا لاحقًا لغيرنا.
      const revert = async () => {
        await table("billing_subscriptions")
          .update({
            plan_id: existing.plan_id,
            plan_code: existing.plan_code,
            ends_at: existing.ends_at,
            source: existing.source,
            note: existing.note,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .eq("ends_at", endsAt.toISOString());
      };
      if (!(await syncEntitlement(input.audience, input.subjectId, input.planCode, endsAt, true))) {
        await revert();
        return { error: "الاشتراك اتسجل بس تفعيل الباقة على الحساب فشل. جرّب الاعتماد تاني." };
      }
      return { subscription: data as BillingSubscription, startsAt, endsAt, revert };
    }

    const { data, error } = await table("billing_subscriptions")
      .insert({
        audience: input.audience,
        subject_id: input.subjectId,
        plan_id: input.planId,
        plan_code: input.planCode,
        status: "active",
        starts_at: now,
        ends_at: endsAt.toISOString(),
        source: input.source,
        note: input.note ?? null,
      })
      .select(SUB_COLUMNS)
      .single();
    if (error || !data) {
      // قيد الاشتراك النشط الواحد: إنشاء متزامن كسب، أعد القراءة ومدّد.
      if (error?.code === "23505") continue;
      return { error: "مقدرناش نفعّل الاشتراك. جرّب تاني." };
    }
    const revert = async () => {
      await table("billing_subscriptions")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("status", "active")
        .eq("ends_at", endsAt.toISOString());
    };
    if (!(await syncEntitlement(input.audience, input.subjectId, input.planCode, endsAt, true))) {
      await revert();
      return { error: "الاشتراك اتسجل بس تفعيل الباقة على الحساب فشل. جرّب الاعتماد تاني." };
    }
    return { subscription: data as BillingSubscription, startsAt, endsAt, revert };
  }
  return { error: "مقدرناش نفعّل الاشتراك. جرّب تاني." };
}

export interface CreateRequestResult {
  invoice?: BillingInvoice;
  error?: string;
  status?: number;
}

/** طلب دفع يدوي من المستخدم: السعر والمدة من صف الخطة على السيرفر فقط. */
export async function createPaymentRequest(input: {
  audience: BillingAudience;
  subjectId: string;
  planId: string;
  method: PaymentMethod;
  payerReference?: string | null;
  transferReference?: string | null;
  note?: string | null;
  idempotencyKey?: string | null;
  promoCode?: string | null;
}): Promise<CreateRequestResult> {
  let { data: planRow, error: planError } = await table("billing_plans")
    .select(PLAN_COLUMNS)
    .eq("id", input.planId)
    .eq("audience", input.audience)
    .maybeSingle();
  if (planError) {
    const retry = await table("billing_plans")
      .select(PLAN_COLUMNS_LEGACY)
      .eq("id", input.planId)
      .eq("audience", input.audience)
      .maybeSingle();
    planRow = retry.data;
    planError = retry.error;
  }
  if (planError || !planRow) {
    return { error: "الخطة دي مش متاحة. حدّث الصفحة وجرّب تاني.", status: 404 };
  }
  const plan = normalizePlan(planRow as Record<string, unknown>);
  const freeRejection = freeReactivationRejection(plan);
  if (freeRejection) return { error: freeRejection, status: 409 };
  if (!plan.is_public || !purchasable(plan) || !BILLING_CODES[input.audience].includes(plan.code)) {
    return { error: "الخطة دي مش قابلة للشراء من الموقع. كلّمنا على واتساب.", status: 400 };
  }

  if (input.idempotencyKey) {
    const { data: duplicate } = await table("billing_invoices")
      .select(INVOICE_COLUMNS)
      .eq("idempotency_key", input.idempotencyKey)
      .eq("subject_id", input.subjectId)
      .maybeSingle();
    if (duplicate) return { invoice: duplicate as BillingInvoice };
  }

  const { count: pendingCount } = await table("billing_invoices")
    .select("id", { count: "exact", head: true })
    .eq("audience", input.audience)
    .eq("subject_id", input.subjectId)
    .eq("status", "pending");
  if ((pendingCount ?? 0) >= 3) {
    return {
      error: "عندك 3 طلبات دفع بانتظار المراجعة بالفعل. استنى اعتمادها أو الغي طلب قديم.",
      status: 409,
    };
  }

  // الخطة الهجينة خادميًا: قائمة حقيقية، إطلاق تأسيسي بلا كود أثناء
  // العرض، سعر برومو ثابت لأول دفعة بالكود، وتجديد ذكية فوج التأسيس
  // بسعر الإطلاق مقفل 6 شهور. بعده سعر القائمة فعلًا.
  let promoCode: string | null = null;
  let referralTeacherId: string | null = null;
  // شروط برومو صاحب الكود لهذه الباقة: مخصصة من المالك أو افتراضية
  // عالمية من billing_plans عند غياب إعداد الباقة (هجرة 081).
  let promoTerms: ReturnType<typeof resolvePromoTerms> | null = null;
  if (input.promoCode?.trim()) {
    if (input.audience !== "student") {
      return { error: "كود الخصم ده للطلاب بس.", status: 400 };
    }
    const promo = await resolvePromoCode(input.promoCode);
    if (!promo) return { error: "كود الخصم مش صحيح أو مش شغال. راجعه وجرّب تاني.", status: 400 };
    const eligibility = await checkStudentPromoEligibility(input.subjectId);
    if (!eligibility.eligible) return studentPromoRejection(eligibility.reason);
    promoCode = promo.code;
    referralTeacherId = promo.teacher_id;
    const settings = await promoSettingsForCode(promo);
    const setting = settings.find(
      (item) => item.plan_key === resolvePromoTerms(plan).planKey
    );
    promoTerms = resolvePromoTerms(plan, setting ?? null);
  }
  const pricingContext = input.audience === "student"
    ? await studentPricingContext(input.subjectId)
    : null;
  const priced = pricingContext
    ? priceStudentPlan(plan, pricingContext, Boolean(promoCode))
    : { amount: plan.price_amount, kind: "list" as const };
  let amount = priced.amount;
  let priceKind = priced.kind;
  // إعداد مخصص يحل محل سعر البرومو العالمي، والافتراضي يطبق سعر
  // billing_plans نفسه. غياب سعر برومو عالمي بلا تخصيص يفضل على
  // منطق الإطلاق/القائمة القديم كما هو.
  const promoTermsApplied = Boolean(
    promoCode && promoTerms && (promoTerms.customized || plan.promo_price_amount != null)
  );
  if (promoTermsApplied && promoTerms) {
    amount = promoTerms.finalAmount;
    priceKind = "promo";
  }
  // حجز تأسيس ذري بطلاب مميزين أثناء العرض فقط. البرومو نفسه دائم
  // لأول دفعة حتى بعد انتهاء العرض أو اكتمال 500، فلا يتأثر بالحجز؛
  // سعر الإطلاق بلا كود وحده يرجع للقائمة لو الحجز فشل.
  let foundingClaim = false;
  if (
    pricingContext?.offer.active
    && pricingContext.priorPaid === 0
    && (priceKind === "launch" || priceKind === "promo")
  ) {
    try {
      const { data: claimed } = await createAdminClient().rpc(
        "claim_founding_offer" as never,
        { p_subject_id: input.subjectId } as never
      );
      foundingClaim = claimed === true;
    } catch {
      foundingClaim = false;
    }
    if (!foundingClaim && priceKind === "launch") {
      amount = plan.price_amount;
      priceKind = "list";
    }
  }
  const discount = Math.max(0, plan.price_amount - amount);
  // لقطة شروط البرومو وقت إنشاء الفاتورة: تغيير إعدادات المدرس أو
  // الأسعار العالمية لاحقًا لا يغيّر خصم هذه الفاتورة ولا عمولتها،
  // وصفر العمولة الصريح يتخزن صفرًا ويُحترم عند الاعتماد.
  const termsSnapshot = promoTermsApplied && promoTerms
    ? snapshotPromoTerms(promoTerms)
    : null;
  const commissionSnapshot = termsSnapshot
    ? termsSnapshot.commission_amount
    : promoCode
      ? plan.commission_amount ?? null
      : null;

  const invoicePayload: Record<string, unknown> = {
    audience: input.audience,
    subject_id: input.subjectId,
    plan_id: plan.id,
    plan_code: plan.code,
    plan_name: plan.name,
    duration_days: plan.duration_days,
    amount,
    list_amount: plan.price_amount,
    discount_amount: discount,
    promo_code: promoCode,
    referral_teacher_id: referralTeacherId,
    price_kind: priceKind,
    founding_claim: foundingClaim,
    commission_amount: commissionSnapshot,
    promo_discount_kind: termsSnapshot?.promo_discount_kind ?? null,
    promo_discount_value: termsSnapshot?.promo_discount_value ?? null,
    commission_kind: termsSnapshot?.commission_kind ?? null,
    commission_value: termsSnapshot?.commission_value ?? null,
    currency: plan.currency,
    status: "pending",
    method: input.method,
    payer_reference: input.payerReference?.slice(0, 120) || null,
    transfer_reference: input.transferReference?.slice(0, 120) || null,
    note: input.note?.slice(0, 500) || null,
    idempotency_key: input.idempotencyKey || null,
  };
  let { data, error } = await table("billing_invoices")
    .insert(invoicePayload)
    .select(INVOICE_COLUMNS_PROMO_SETTINGS)
    .single();
  if (error && (error as { code?: string }).code !== "23505") {
    // قبل هجرة 081 أعمدة اللقطة الموسعة مش موجودة: أعد الإدخال
    // بدونها (الإعدادات المخصصة نفسها غايبة قبل الهجرة، فالشروط
    // افتراضية ولقطة commission_amount وحدها تكفي كالسابق).
    const {
      promo_discount_kind: _dk,
      promo_discount_value: _dv,
      commission_kind: _ck,
      commission_value: _cv,
      ...legacyPayload
    } = invoicePayload;
    const retry = await table("billing_invoices")
      .insert(legacyPayload)
      .select(INVOICE_COLUMNS_GROWTH)
      .single();
    if (!retry.error && retry.data) {
      data = retry.data;
      error = null;
    } else if (promoCode) {
      error = retry.error ?? error;
    }
    // بلا برومو: الخطأ الأصلي يكمل لمسار الإدخال الأساسي تحت.
  }
  if (error || !data) {
    // سباق إعادة إرسال بنفس مفتاح عدم التكرار: الطلب الأول اتسجل فعلًا،
    // نرجّعه بدل خطأ يخلي المستخدم يعمل طلبًا تانيًا.
    if (input.idempotencyKey) {
      const { data: duplicate } = await table("billing_invoices")
        .select(INVOICE_COLUMNS)
        .eq("idempotency_key", input.idempotencyKey)
        .eq("subject_id", input.subjectId)
        .maybeSingle();
      if (duplicate) return { invoice: duplicate as BillingInvoice };
    }
    if (promoCode) {
      // فهرس 066 الفريد: طلب معلّق مخصوم تاني كسب سباق الإنشاء بين
      // فحص الأهلية والإدخال. دي مش عطل تجهيز — دي حالة «عندك طلب
      // معلّق بالبرومو» نفسها، فرسالتها هي الصح.
      if ((error as { code?: string }).code === "23505") {
        return studentPromoRejection("pending_promo");
      }
      return { error: "كود الخصم بيجهز دلوقتي. جرّب بعد شوية أو كلّمنا على واتساب.", status: 503 };
    }
    const retry = await table("billing_invoices")
      .insert({
        audience: input.audience,
        subject_id: input.subjectId,
        plan_id: plan.id,
        plan_code: plan.code,
        plan_name: plan.name,
        duration_days: plan.duration_days,
        amount,
        currency: plan.currency,
        status: "pending",
        method: input.method,
        payer_reference: input.payerReference?.slice(0, 120) || null,
        transfer_reference: input.transferReference?.slice(0, 120) || null,
        note: input.note?.slice(0, 500) || null,
        idempotency_key: input.idempotencyKey || null,
      })
      .select(INVOICE_COLUMNS)
      .single();
    if (retry.error || !retry.data) {
      return { error: "مقدرناش نسجّل طلب الدفع. جرّب تاني.", status: 500 };
    }
    return finishCreateRequest(input, plan, retry.data as BillingInvoice, amount, discount, promoCode);
  }
  return finishCreateRequest(input, plan, data as BillingInvoice, amount, discount, promoCode);
}

async function finishCreateRequest(
  input: { audience: BillingAudience; subjectId: string; method: PaymentMethod },
  plan: BillingPlan,
  data: BillingInvoice,
  amount: number,
  discount: number,
  promoCode: string | null
): Promise<CreateRequestResult> {

  if (input.audience === "student") {
    await recordAttribution({
      studentUserId: input.subjectId,
      promoCode,
      source: promoCode ? "teacher_promo" : "billing",
    });
  }
  await logEvent({
    actor: `${input.audience}:${input.subjectId}`,
    action: "invoice.requested",
    audience: input.audience,
    subjectId: input.subjectId,
    invoiceId: data.id,
    details: { plan_code: plan.code, amount, list_amount: plan.price_amount, discount, promo_code: promoCode, method: input.method },
  });
  return { invoice: data as BillingInvoice };
}

/**
 * مراجعة المالك لفاتورة معلّقة. الاعتماد شرطي: التحديث بيتم بس لو الحالة
 * لسه pending، فالضغطة المكررة أو مراجعة اتنين في نفس الوقت ما تمدّدش
 * الاشتراك مرتين — التانية بترجع 409.
 */
export async function reviewInvoice(input: {
  invoiceId: string;
  action: "approve" | "reject";
  note?: string | null;
  actor: string;
}): Promise<{ invoice?: BillingInvoice; error?: string; status?: number }> {
  const now = new Date().toISOString();
  const { data: claimed, error: claimError } = await table("billing_invoices")
    .update({
      status: input.action === "approve" ? "paid" : "rejected",
      reviewed_by: input.actor,
      reviewed_at: now,
      review_note: input.note?.slice(0, 500) || null,
      updated_at: now,
    })
    .eq("id", input.invoiceId)
    .eq("status", "pending")
    .select(INVOICE_COLUMNS)
    .maybeSingle();

  if (claimError) {
    // فهرس 066 الفريد: اعتماد متزامن لطلب مخصوم تاني بقى paid الأول،
    // فتحديثنا لـpaid اترفض من القاعدة. الفاتورة لسه pending، والخصم
    // راح للأول — نفس نتيجة حارس ما بعد الحجز تحت، برسالة صريحة.
    if ((claimError as { code?: string }).code === "23505") {
      return {
        error:
          "الطلب ده شايل خصم برومو والطالب دفع قبل كده، والخصم لأول دفع بس. ارفض الطلب وخليه يعمل طلب جديد بالسعر الكامل.",
        status: 409,
      };
    }
    return { error: "مقدرناش نراجع الفاتورة. جرّب تاني.", status: 500 };
  }
  if (!claimed) {
    return { error: "الفاتورة دي اتراجعت بالفعل أو مش موجودة.", status: 409 };
  }
  const invoice = claimed as BillingInvoice;
  // حقول البرومو (ترحيل 053) بتتقرأ لوحدها best-effort عشان مراجعة
  // الفاتورة ما تقعش لو الترحيل لسه ما اتطبقش.
  try {
    for (const columns of [
      "list_amount, discount_amount, promo_code, referral_teacher_id, price_kind, founding_lock_until, founding_claim, commission_amount, promo_discount_kind, promo_discount_value, commission_kind, commission_value",
      "list_amount, discount_amount, promo_code, referral_teacher_id, price_kind, founding_lock_until, founding_claim, commission_amount",
    ]) {
      const { data: growthFields, error: growthError } = await table("billing_invoices")
        .select(columns)
        .eq("id", invoice.id)
        .maybeSingle();
      if (!growthError && growthFields) {
        Object.assign(invoice, growthFields);
        break;
      }
    }
  } catch {
    // بدون حقول برومو — المراجعة تكمل عادي.
  }

  // حارس اعتماد البرومو بعد حجز الفاتورة (claim) مش قبله: الفحص قبل
  // الحجز كان سباقًا — اعتمادان متزامنان لطلبين مخصومين يشوفوا الاتنين
  // «مفيش دفع سابق» ويعدّوا بخصمين وعمولتين. بعد ما فاتورتنا بقت paid،
  // أي فاتورة مدفوعة تانية (سابقة أو كسبت سباق الاعتماد) بتوقفنا ونرجّع
  // فاتورتنا pending، فخصم واحد بس يقدر يكمل مهما كان ترتيب التداخل.
  if (input.action === "approve" && invoice.audience === "student" && invoice.promo_code) {
    const { count: priorPaid, error: priorError } = await table("billing_invoices")
      .select("id", { count: "exact", head: true })
      .eq("audience", "student")
      .eq("subject_id", invoice.subject_id)
      .eq("status", "paid")
      .gt("amount", 0)
      .neq("id", invoice.id);
    if (priorError || (priorPaid ?? 0) > 0) {
      await table("billing_invoices")
        .update({ status: "pending", reviewed_by: null, reviewed_at: null, updated_at: new Date().toISOString() })
        .eq("id", invoice.id)
        .eq("status", "paid");
      return priorError
        ? { error: "مقدرناش نتحقق من أهلية خصم البرومو. جرّب الاعتماد تاني.", status: 500 }
        : {
            error:
              "الطلب ده شايل خصم برومو والطالب دفع قبل كده، والخصم لأول دفع بس. ارفض الطلب وخليه يعمل طلب جديد بالسعر الكامل.",
            status: 409,
          };
    }
  }

  if (input.action === "reject") {
    await logEvent({
      actor: input.actor,
      action: "invoice.rejected",
      audience: invoice.audience,
      subjectId: invoice.subject_id,
      invoiceId: invoice.id,
      details: { note: input.note ?? null },
    });
    await auditOwnerAction({
      action: "billing.invoice.reject",
      entityType: "billing_invoice",
      entityId: invoice.id,
      details: { invoice_number: invoice.invoice_number, amount: invoice.amount },
    });
    return { invoice };
  }

  const activated = await activateSubscription({
    audience: invoice.audience,
    subjectId: invoice.subject_id,
    planId: invoice.plan_id,
    planCode: invoice.plan_code,
    durationDays: invoice.duration_days,
    source: "manual_payment",
  });
  if ("error" in activated) {
    // رجّع الفاتورة pending عشان الاعتماد يتعاد بدل ما تفضل مدفوعة بلا تفعيل.
    await table("billing_invoices")
      .update({ status: "pending", reviewed_by: null, reviewed_at: null, updated_at: new Date().toISOString() })
      .eq("id", invoice.id)
      .eq("status", "paid");
    return { error: activated.error, status: 500 };
  }

  // أول دفعة أثناء عرض التأسيس تدخل فوج التأسيس: تجديد الذكية بسعر
  // الإطلاق مقفل 6 شهور من بداية أول فترة مدفوعة.
  let foundingLockUntil: string | null = invoice.founding_lock_until ?? null;
  if (
    invoice.audience === "student"
    && invoice.founding_claim === true
    && !foundingLockUntil
  ) {
    const lock = new Date(activated.startsAt);
    lock.setMonth(lock.getMonth() + FOUNDING_OFFER.foundingLockMonths);
    foundingLockUntil = lock.toISOString();
  }
  // لقطة الفاتورة أولًا وصفرها مقصود؛ قراءة الخطة احتياط للفواتير
  // القديمة بلا لقطة شروط أصلًا، ولا تتجاوز لقطة مخصصة أبدًا.
  let commissionAmount: number | null = invoice.commission_amount ?? null;
  if (commissionAmount == null && !invoice.commission_kind && invoice.plan_id) {
    const { data: planRow } = await table("billing_plans")
      .select("commission_amount")
      .eq("id", invoice.plan_id)
      .maybeSingle();
    commissionAmount = planRow?.commission_amount == null ? null : Number(planRow.commission_amount);
  }
  await recordCommission({
    ...invoice,
    period_starts_at: activated.startsAt.toISOString(),
    subscription_id: activated.subscription.id,
    commission_amount: commissionAmount,
  });
  const { data: updated } = await table("billing_invoices")
    .update({
      subscription_id: activated.subscription.id,
      period_starts_at: activated.startsAt.toISOString(),
      period_ends_at: activated.endsAt.toISOString(),
      founding_lock_until: foundingLockUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id)
    .select(INVOICE_COLUMNS)
    .single();

  await logEvent({
    actor: input.actor,
    action: "invoice.approved",
    audience: invoice.audience,
    subjectId: invoice.subject_id,
    invoiceId: invoice.id,
    subscriptionId: activated.subscription.id,
    details: {
      invoice_number: invoice.invoice_number,
      amount: invoice.amount,
      ends_at: activated.endsAt.toISOString(),
    },
  });
  await auditOwnerAction({
    action: "billing.invoice.approve",
    entityType: "billing_invoice",
    entityId: invoice.id,
    details: {
      invoice_number: invoice.invoice_number,
      amount: invoice.amount,
      audience: invoice.audience,
      subject_id: invoice.subject_id,
      ends_at: activated.endsAt.toISOString(),
    },
  });
  return { invoice: (updated as BillingInvoice) ?? invoice };
}

/** منح/تمديد إداري: فاتورة صفر بطريقة owner_grant — مش إيراد أبدًا. */
export async function grantSubscription(input: {
  audience: BillingAudience;
  subjectId: string;
  planId: string;
  note?: string | null;
  actor: string;
  idempotencyKey?: string | null;
}): Promise<{ subscription?: BillingSubscription; invoice?: BillingInvoice; error?: string; status?: number }> {
  // إعادة إرسال نفس المنح (شبكة وقعت بعد التنفيذ) ما تمدّدش تاني.
  if (input.idempotencyKey) {
    const { data: duplicate } = await table("billing_invoices")
      .select(INVOICE_COLUMNS)
      .eq("idempotency_key", input.idempotencyKey)
      .eq("method", "owner_grant")
      .maybeSingle();
    if (duplicate) return { invoice: duplicate as BillingInvoice };
  }
  const { data: planRow, error: planError } = await table("billing_plans")
    .select(PLAN_COLUMNS)
    .eq("id", input.planId)
    .eq("audience", input.audience)
    .maybeSingle();
  if (planError || !planRow) return { error: "الخطة مش موجودة.", status: 404 };
  const plan = normalizePlan(planRow as Record<string, unknown>);
  if (!BILLING_CODES[input.audience].includes(plan.code)) {
    return { error: "كود الخطة مش مربوط بباقة معروفة في الفرض الحالي.", status: 400 };
  }

  const activated = await activateSubscription({
    audience: input.audience,
    subjectId: input.subjectId,
    planId: plan.id,
    planCode: plan.code,
    durationDays: plan.duration_days,
    source: "owner_grant",
    note: input.note ?? null,
  });
  if ("error" in activated) return { error: activated.error, status: 500 };

  const now = new Date().toISOString();
  const { data: invoice, error: invoiceError } = await table("billing_invoices")
    .insert({
      subscription_id: activated.subscription.id,
      audience: input.audience,
      subject_id: input.subjectId,
      plan_id: plan.id,
      plan_code: plan.code,
      plan_name: plan.name,
      duration_days: plan.duration_days,
      amount: 0,
      currency: plan.currency,
      status: "paid",
      method: "owner_grant",
      note: input.note?.slice(0, 500) || null,
      period_starts_at: activated.startsAt.toISOString(),
      period_ends_at: activated.endsAt.toISOString(),
      reviewed_by: input.actor,
      reviewed_at: now,
      idempotency_key: input.idempotencyKey || null,
    })
    .select(INVOICE_COLUMNS)
    .single();
  if (invoiceError || !invoice) {
    // من غير فاتورة منح مفيش سجل — نرجّع التمديد عشان إعادة المحاولة ما تضاعفش.
    await activated.revert();
    // سباق منحين بنفس مفتاح عدم التكرار: اللي كسب سجّل فاتورته، نرجّعها
    // بدل خطأ، وتمديدنا إحنا اتراجع فوق فمفيش تمديد مزدوج.
    if (input.idempotencyKey) {
      const { data: duplicate } = await table("billing_invoices")
        .select(INVOICE_COLUMNS)
        .eq("idempotency_key", input.idempotencyKey)
        .eq("method", "owner_grant")
        .maybeSingle();
      if (duplicate) return { invoice: duplicate as BillingInvoice };
    }
    return { error: "مقدرناش نسجّل المنح. جرّب تاني.", status: 500 };
  }

  await logEvent({
    actor: input.actor,
    action: "subscription.granted",
    audience: input.audience,
    subjectId: input.subjectId,
    invoiceId: invoice?.id ?? null,
    subscriptionId: activated.subscription.id,
    details: { plan_code: plan.code, days: plan.duration_days, ends_at: activated.endsAt.toISOString() },
  });
  await auditOwnerAction({
    action: "billing.subscription.grant",
    entityType: input.audience,
    entityId: input.subjectId,
    details: { plan_code: plan.code, days: plan.duration_days, ends_at: activated.endsAt.toISOString() },
  });
  return { subscription: activated.subscription, invoice: invoice as BillingInvoice };
}

/** إلغاء إداري فوري: الاشتراك بيتلغي والاستحقاق بيقف، كله بسجل تدقيق. */
export async function cancelSubscription(input: {
  subscriptionId: string;
  note?: string | null;
  actor: string;
}): Promise<{ subscription?: BillingSubscription; error?: string; status?: number }> {
  const { data: sub, error } = await table("billing_subscriptions")
    .select(SUB_COLUMNS)
    .eq("id", input.subscriptionId)
    .maybeSingle();
  if (error || !sub) return { error: "الاشتراك مش موجود.", status: 404 };
  if (sub.status === "cancelled") return { error: "الاشتراك ملغي بالفعل.", status: 409 };

  const { data: updated, error: updateError } = await table("billing_subscriptions")
    .update({
      status: "cancelled",
      note: input.note?.slice(0, 500) || sub.note,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sub.id)
    .neq("status", "cancelled")
    .select(SUB_COLUMNS)
    .maybeSingle();
  if (updateError || !updated) return { error: "مقدرناش نلغي الاشتراك. جرّب تاني.", status: 500 };

  if (!(await syncEntitlement(sub.audience, sub.subject_id, sub.plan_code, null, false))) {
    await table("billing_subscriptions")
      .update({ status: sub.status, note: sub.note, updated_at: new Date().toISOString() })
      .eq("id", sub.id);
    return { error: "إيقاف الباقة على الحساب فشل، فالإلغاء ما اتنفذش. جرّب تاني.", status: 500 };
  }
  if (sub.audience === "student") {
    await cancelUnpaidCommissionsForStudent(sub.subject_id, "subscription_cancelled_or_refunded");
  }
  await logEvent({
    actor: input.actor,
    action: "subscription.cancelled",
    audience: sub.audience,
    subjectId: sub.subject_id,
    subscriptionId: sub.id,
    details: { plan_code: sub.plan_code, note: input.note ?? null },
  });
  await auditOwnerAction({
    action: "billing.subscription.cancel",
    entityType: sub.audience,
    entityId: sub.subject_id,
    details: { subscription_id: sub.id, plan_code: sub.plan_code },
  });
  return { subscription: updated as BillingSubscription };
}

/**
 * تفعيل يدوي من قسم «التفعيلات» بالمالك: اختار الشخص والباقة والمدة،
 * وأكد استلام الدفع على واتساب المنصة. بنفس مسار الفاتورة والاعتماد
 * الموجود (فاتورة مدفوعة + اشتراك + سجل)، مش نظام موازي. المبلغ
 * الافتراضي من تسعير الخطة على السيرفر (تأسيس/تجديد مقفل للطالب)،
 * والمالك يقدر يثبت المبلغ المستلم فعليًا ومدة مختلفة عند الاتفاق —
 * بيتسجل في الفاتورة والسجل. مفتاح عدم تكرار يمنع تفعيلًا مكررًا.
 */
export async function manualActivateSubscription(input: {
  audience: BillingAudience;
  subjectId: string;
  planId: string;
  durationDays?: number | null;
  amountReceived?: number | null;
  note?: string | null;
  actor: string;
  idempotencyKey?: string | null;
}): Promise<{ invoice?: BillingInvoice; error?: string; status?: number }> {
  if (input.idempotencyKey) {
    const { data: duplicate } = await table("billing_invoices")
      .select(INVOICE_COLUMNS)
      .eq("idempotency_key", input.idempotencyKey)
      .eq("subject_id", input.subjectId)
      .maybeSingle();
    if (duplicate) {
      const existing = duplicate as BillingInvoice;
      if (existing.status === "paid") return { invoice: existing };
      if (existing.status === "pending") {
        return reviewInvoice({ invoiceId: existing.id, action: "approve", note: input.note ?? null, actor: input.actor });
      }
      return { error: "محاولة التفعيل دي اتسجلت قبل كده بحالة مش قابلة للاعتماد. حدّث الصفحة وجرّب من جديد.", status: 409 };
    }
  }

  const { data: planRow, error: planError } = await table("billing_plans")
    .select(PLAN_COLUMNS)
    .eq("id", input.planId)
    .eq("audience", input.audience)
    .maybeSingle();
  if (planError || !planRow) return { error: "الخطة مش موجودة.", status: 404 };
  const plan = normalizePlan(planRow as Record<string, unknown>);
  if (!BILLING_CODES[input.audience].includes(plan.code)) {
    return { error: "كود الخطة مش مربوط بباقة معروفة في الفرض الحالي.", status: 400 };
  }
  const durationDays = input.durationDays ?? plan.duration_days;
  const customDuration = durationDays !== plan.duration_days;
  const customAmount = input.amountReceived != null;

  let invoice: BillingInvoice | undefined;
  if (!customDuration && !customAmount && plan.is_public && purchasable(plan)) {
    const created = await createPaymentRequest({
      audience: input.audience,
      subjectId: input.subjectId,
      planId: input.planId,
      method: "whatsapp",
      note: input.note ?? "تفعيل يدوي من قسم التفعيلات بعد دفع واتساب",
      idempotencyKey: input.idempotencyKey ?? null,
    });
    if (!created.invoice) return { error: created.error, status: created.status };
    invoice = created.invoice;
    if (invoice.status === "paid") return { invoice };
  } else {
    const amount = customAmount ? Number(input.amountReceived) : plan.price_amount;
    if (!Number.isFinite(amount) || amount < 0) return { error: "المبلغ المستلم مش مظبوط.", status: 400 };
    const { data, error } = await table("billing_invoices")
      .insert({
        audience: input.audience,
        subject_id: input.subjectId,
        plan_id: plan.id,
        plan_code: plan.code,
        plan_name: plan.name,
        duration_days: durationDays,
        amount,
        currency: plan.currency,
        status: "pending",
        method: "whatsapp",
        note: input.note?.slice(0, 500) || "تفعيل يدوي من قسم التفعيلات بعد دفع واتساب",
        idempotency_key: input.idempotencyKey || null,
      })
      .select(INVOICE_COLUMNS)
      .single();
    if (error || !data) {
      if (input.idempotencyKey && (error as { code?: string })?.code === "23505") {
        const { data: duplicate } = await table("billing_invoices")
          .select(INVOICE_COLUMNS)
          .eq("idempotency_key", input.idempotencyKey)
          .eq("subject_id", input.subjectId)
          .maybeSingle();
        if (duplicate && (duplicate as BillingInvoice).status === "pending") {
          invoice = duplicate as BillingInvoice;
        } else if (duplicate) {
          return { invoice: duplicate as BillingInvoice };
        }
      }
      if (!invoice) return { error: "مقدرناش نسجّل فاتورة التفعيل. جرّب تاني.", status: 500 };
    } else {
      invoice = data as BillingInvoice;
    }
    await logEvent({
      actor: input.actor,
      action: "invoice.requested",
      audience: input.audience,
      subjectId: input.subjectId,
      invoiceId: invoice.id,
      details: { plan_code: plan.code, amount, duration_days: durationDays, method: "whatsapp", manual_activation: true },
    });
  }

  const reviewed = await reviewInvoice({
    invoiceId: invoice.id,
    action: "approve",
    note: input.note ?? "استلام دفع واتساب مؤكد من قسم التفعيلات",
    actor: input.actor,
  });
  if (!reviewed.invoice) return reviewed;
  await auditOwnerAction({
    action: "billing.manual_activation",
    entityType: input.audience,
    entityId: input.subjectId,
    details: {
      invoice_number: reviewed.invoice.invoice_number,
      plan_code: plan.code,
      amount: reviewed.invoice.amount,
      duration_days: durationDays,
    },
  });
  return reviewed;
}

/** بنود تسوية إيرادات يعدّلها المالك في أي وقت — في سجل الفوترة نفسه. */
export interface RevenueAdjustment {
  id: string;
  amount: number;
  reason: string;
  created_at: string;
  updated_at: string | null;
}

export async function revenueAdjustments(): Promise<RevenueAdjustment[]> {
  try {
    const { data, error } = await table("billing_events")
      .select("id, details, created_at")
      .eq("action", "revenue.adjustment")
      .order("created_at", { ascending: false })
      .limit(500)
      .abortSignal(AbortSignal.timeout(5000));
    if (error || !data) return [];
    return (data as { id: string; details: Record<string, unknown>; created_at: string }[]).map((row) => ({
      id: row.id,
      amount: Number(row.details?.amount || 0),
      reason: String(row.details?.reason ?? ""),
      created_at: row.created_at,
      updated_at: row.details?.updated_at ? String(row.details.updated_at) : null,
    }));
  } catch {
    return [];
  }
}
