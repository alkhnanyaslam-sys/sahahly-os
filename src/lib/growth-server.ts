import { createAdminClient } from "@/lib/supabase/server";
import {
  commissionEffectiveStatus,
  commissionEligibleAt,
  fixedCommissionForPlan,
  normalizePromoCode,
  promoCodeForTeacher,
  sanitizeSource,
  studentPromoEligibility,
  type FunnelRow,
  type StudentPromoEligibility,
} from "@/lib/growth";

/**
 * نمو المبيعات على السيرفر. كل القراءات محدودة الحجم ومفهرسة، والفشل
 * بيتحول لقيم فاضية بدل ما يوقع صفحة — خصوصًا قبل تطبيق ترحيل 053.
 */

// eslint-disable-next-line
type AnyTable = any;

function table(name: string): AnyTable {
  return createAdminClient().from(name) as AnyTable;
}

export interface ReferralCode {
  teacher_id: string;
  code: string;
  student_discount_percent: number;
  teacher_commission_percent: number;
  is_active: boolean;
}

const CODE_COLUMNS =
  "teacher_id, code, student_discount_percent, teacher_commission_percent, is_active";

function normalizeCode(row: Record<string, unknown>): ReferralCode {
  return {
    teacher_id: String(row.teacher_id),
    code: String(row.code),
    student_discount_percent: 0,
    teacher_commission_percent: 0,
    is_active: row.is_active !== false,
  };
}

/** كود المدرس: بيتنشأ أول مرة يفتح صفحة النمو، وبعدين ثابت. */
export async function ensureTeacherCode(teacherId: string): Promise<ReferralCode | null> {
  try {
    const { data: existing } = await table("growth_referral_codes")
      .select(CODE_COLUMNS)
      .eq("teacher_id", teacherId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (existing) return normalizeCode(existing);

    const base = promoCodeForTeacher(teacherId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = attempt === 0 ? base : `${base}${attempt}`;
      const { data, error } = await table("growth_referral_codes")
        .insert({ teacher_id: teacherId, code })
        .select(CODE_COLUMNS)
        .single();
      if (!error && data) return normalizeCode(data);
      // تصادم كود نادر: جرّب لاحقة. تصادم مدرس: اقرأ الموجود.
      const { data: raced } = await table("growth_referral_codes")
        .select(CODE_COLUMNS)
        .eq("teacher_id", teacherId)
        .maybeSingle();
      if (raced) return normalizeCode(raced);
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolvePromoCode(
  raw: string | null | undefined
): Promise<ReferralCode | null> {
  const code = normalizePromoCode(raw);
  if (!code) return null;
  try {
    const { data } = await table("growth_referral_codes")
      .select(CODE_COLUMNS)
      .eq("code", code)
      .eq("is_active", true)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    return data ? normalizeCode(data) : null;
  } catch {
    return null;
  }
}

/**
 * فحص خادمي لأهلية خصم البرومو قبل تطبيقه أو تسجيل طلب بيه:
 * الخصم مرة واحدة على أول دفع فقط. أي فاتورة مدفوعة سابقة بمبلغ فعلي
 * (منح الإدارة الصفري مش دفع) تقفله نهائيًا، وأي طلب معلّق شايل برومو
 * يقفله مؤقتًا عشان ما يتعملش طلبين مخصومين ويتعتمدوا الاتنين.
 * فشل القراءة = رفض آمن (unavailable) بدل خصم مكرر بالغلط.
 */
export type StudentPromoCheck =
  | StudentPromoEligibility
  | { eligible: false; reason: "unavailable" };

export async function checkStudentPromoEligibility(
  studentUserId: string
): Promise<StudentPromoCheck> {
  try {
    const [paid, pendingPromo] = await Promise.all([
      table("billing_invoices")
        .select("id", { count: "exact", head: true })
        .eq("audience", "student")
        .eq("subject_id", studentUserId)
        .eq("status", "paid")
        .gt("amount", 0)
        .abortSignal(AbortSignal.timeout(5000)),
      table("billing_invoices")
        .select("id", { count: "exact", head: true })
        .eq("audience", "student")
        .eq("subject_id", studentUserId)
        .eq("status", "pending")
        .not("promo_code", "is", null)
        .abortSignal(AbortSignal.timeout(5000)),
    ]);
    if (paid.error || pendingPromo.error) return { eligible: false, reason: "unavailable" };
    return studentPromoEligibility({
      priorPaidInvoices: paid.count ?? 0,
      pendingPromoInvoices: pendingPromo.count ?? 0,
    });
  } catch {
    return { eligible: false, reason: "unavailable" };
  }
}

/** رسالة الطالب حسب سبب رفض الخصم — واحدة في التحقق وتسجيل الطلب. */
export function studentPromoRejection(reason: "already_paid" | "pending_promo" | "unavailable"): {
  error: string;
  status: number;
} {
  if (reason === "already_paid") {
    return {
      error:
        "سعر برومو المدرس لأول دفع بس، وإنت دفعت قبل كده فمش هيتطبق على التجديد. السعر المعروض هو اللي هتدفعه.",
      status: 400,
    };
  }
  if (reason === "pending_promo") {
    return {
      error:
        "عندك طلب تفعيل معلّق بالبرومو بالفعل. استنى اعتماده أو الغيه الأول، لأن الخصم مرة واحدة على أول دفع بس.",
      status: 409,
    };
  }
  return { error: "كود الخصم بيجهز دلوقتي. جرّب بعد شوية أو كلّمنا على واتساب.", status: 503 };
}

/** إسناد أول لمسة: أول مصدر للطالب هو اللي يثبت، وما يتغيرش بعدين. */
export async function recordAttribution(input: {
  studentUserId: string;
  promoCode?: string | null;
  source?: string | null;
  utmCampaign?: string | null;
}): Promise<void> {
  try {
    const promo = await resolvePromoCode(input.promoCode);
    await table("growth_attributions").insert({
      student_user_id: input.studentUserId,
      referral_code: promo?.code ?? normalizePromoCode(input.promoCode),
      teacher_id: promo?.teacher_id ?? null,
      source: promo ? "teacher_promo" : sanitizeSource(input.source),
      utm_campaign: input.utmCampaign?.slice(0, 80) || null,
    });
  } catch {
    // موجود أصلًا (unique) أو الترحيل لسه ما اتطبقش — الإسناد ما يعطّلش التسجيل.
  }
}

/**
 * عمولة مدرس ثابتة حسب الباقة، مؤجلة الصرف حتى إكمال أول شهر
 * أو انتهاء استرداد الترم. مرة واحدة لأول دفعة بالكود فقط.
 */
export async function recordCommission(invoice: {
  id: string;
  audience: string;
  subject_id: string;
  amount: number;
  promo_code?: string | null;
  referral_teacher_id?: string | null;
  plan_code?: string | null;
  duration_days?: number | null;
  period_starts_at?: string | null;
  subscription_id?: string | null;
  commission_amount?: number | null;
}): Promise<void> {
  if (invoice.audience !== "student" || !invoice.referral_teacher_id) return;
  if (!invoice.promo_code?.trim()) return;
  if (!(invoice.amount > 0)) return;
  // إحالة ذاتية: معرّف المدرس هو معرّف حسابه، فطالب بيستخدم كوده هو لا عمولة له.
  if (invoice.referral_teacher_id === invoice.subject_id) return;
  try {
    const { data: priorCommission, error: priorCommissionError } = await table("growth_commissions")
      .select("id")
      .eq("student_user_id", invoice.subject_id)
      .neq("status", "cancelled")
      .limit(1)
      .maybeSingle();
    if (priorCommissionError || priorCommission) return;
    const { data: priorPaid, error: priorPaidError } = await table("billing_invoices")
      .select("id")
      .eq("audience", "student")
      .eq("subject_id", invoice.subject_id)
      .eq("status", "paid")
      .gt("amount", 0)
      .neq("id", invoice.id)
      .limit(1)
      .maybeSingle();
    if (priorPaidError || priorPaid) return;
    const amount = invoice.commission_amount != null && invoice.commission_amount > 0
      ? Number(invoice.commission_amount)
      : fixedCommissionForPlan(invoice.plan_code, invoice.duration_days);
    if (!(amount > 0)) return;
    const startsAt = invoice.period_starts_at ? new Date(invoice.period_starts_at) : new Date();
    const eligibleAt = commissionEligibleAt(
      Number.isFinite(startsAt.getTime()) ? startsAt : new Date(),
      invoice.plan_code,
      invoice.duration_days
    );
    const row = {
      invoice_id: invoice.id,
      teacher_id: invoice.referral_teacher_id,
      student_user_id: invoice.subject_id,
      referral_code: invoice.promo_code ?? null,
      paid_amount: invoice.amount,
      commission_percent: invoice.amount > 0 ? Math.round((amount / invoice.amount) * 10000) / 100 : 0,
      commission_amount: amount,
      status: "pending",
      eligible_at: eligibleAt.toISOString(),
      subscription_id: invoice.subscription_id ?? null,
    };
    const { error } = await table("growth_commissions").insert(row);
    if (error) {
      const { eligible_at: _e, subscription_id: _s, ...legacy } = row;
      await table("growth_commissions").insert(legacy);
    }
  } catch {
    // مكررة أو ترحيل غايب — الاعتماد نفسه ما يقفش.
  }
}

export interface TeacherGrowthStats {
  attributed: number;
  requests: number;
  paid: number;
  revenue: number;
  commissionPending: number;
  commissionPayable: number;
  commissionApproved: number;
  commissionPaid: number;
  commissionCancelled: number;
}

export async function teacherGrowthStats(teacherId: string): Promise<TeacherGrowthStats> {
  const empty: TeacherGrowthStats = {
    attributed: 0, requests: 0, paid: 0, revenue: 0,
    commissionPending: 0, commissionPayable: 0, commissionApproved: 0, commissionPaid: 0,
    commissionCancelled: 0,
  };
  try {
    const [attr, invoices, commissions] = await Promise.all([
      table("growth_attributions")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", teacherId)
        .abortSignal(AbortSignal.timeout(5000)),
      table("billing_invoices")
        .select("status, amount")
        .eq("referral_teacher_id", teacherId)
        .limit(2000)
        .abortSignal(AbortSignal.timeout(5000)),
      table("growth_commissions")
        .select("status, commission_amount, eligible_at")
        .eq("teacher_id", teacherId)
        .limit(2000)
        .abortSignal(AbortSignal.timeout(5000)),
    ]);
    const stats = { ...empty, attributed: attr.count ?? 0 };
    for (const row of invoices.data ?? []) {
      stats.requests += 1;
      if (row.status === "paid") {
        stats.paid += 1;
        stats.revenue += Number(row.amount || 0);
      }
    }
    for (const row of commissions.data ?? []) {
      const amount = Number(row.commission_amount || 0);
      const effective = commissionEffectiveStatus(row.status, row.eligible_at);
      if (effective === "deferred") stats.commissionPending += amount;
      else if (effective === "payable") stats.commissionPayable += amount;
      else if (effective === "approved") stats.commissionApproved += amount;
      else if (effective === "paid") stats.commissionPaid += amount;
      else if (effective === "cancelled") stats.commissionCancelled += amount;
    }
    return stats;
  } catch {
    return empty;
  }
}

export interface OwnerGrowth {
  ready: boolean;
  totals: { attributed: number; requests: number; paid: number; revenue: number; discount: number; commissionPending: number; commissionPayable: number };
  bySource: FunnelRow[];
  byCode: FunnelRow[];
  commissions: Record<string, unknown>[];
}

/** لوحة مصادر وتحويل للمالك: تجميعات محدودة، بلا مسح بنك أو جداول ضخمة. */
export async function ownerGrowth(): Promise<OwnerGrowth> {
  const empty: OwnerGrowth = {
    ready: false,
    totals: { attributed: 0, requests: 0, paid: 0, revenue: 0, discount: 0, commissionPending: 0, commissionPayable: 0 },
    bySource: [], byCode: [], commissions: [],
  };
  try {
    const [attributions, invoices, commissions] = await Promise.all([
      table("growth_attributions")
        .select("source, referral_code")
        .order("created_at", { ascending: false })
        .limit(5000)
        .abortSignal(AbortSignal.timeout(8000)),
      table("billing_invoices")
        .select("status, amount, discount_amount, promo_code, audience, method")
        .eq("audience", "student")
        .order("created_at", { ascending: false })
        .limit(5000)
        .abortSignal(AbortSignal.timeout(8000)),
      table("growth_commissions")
        .select("id, teacher_id, referral_code, paid_amount, commission_amount, status, eligible_at, created_at")
        .order("created_at", { ascending: false })
        .limit(100)
        .abortSignal(AbortSignal.timeout(8000)),
    ]);
    if (attributions.error || invoices.error) return empty;

    const sourceMap = new Map<string, FunnelRow>();
    const codeMap = new Map<string, FunnelRow>();
    const rowFor = (map: Map<string, FunnelRow>, key: string): FunnelRow => {
      const existing = map.get(key);
      if (existing) return existing;
      const created: FunnelRow = { key, attributed: 0, requests: 0, paid: 0, revenue: 0, discount: 0, commission: 0 };
      map.set(key, created);
      return created;
    };

    const totals = { ...empty.totals };
    for (const row of attributions.data ?? []) {
      totals.attributed += 1;
      rowFor(sourceMap, String(row.source || "direct")).attributed += 1;
      if (row.referral_code) rowFor(codeMap, String(row.referral_code)).attributed += 1;
    }
    for (const row of invoices.data ?? []) {
      if (row.method === "owner_grant") continue;
      totals.requests += 1;
      const codeRow = row.promo_code ? rowFor(codeMap, String(row.promo_code)) : null;
      if (codeRow) codeRow.requests += 1;
      if (row.status === "paid") {
        totals.paid += 1;
        totals.revenue += Number(row.amount || 0);
        totals.discount += Number(row.discount_amount || 0);
        if (codeRow) {
          codeRow.paid += 1;
          codeRow.revenue += Number(row.amount || 0);
          codeRow.discount += Number(row.discount_amount || 0);
        }
      }
    }
    for (const row of commissions.data ?? []) {
      const effective = commissionEffectiveStatus(row.status, row.eligible_at);
      if (effective === "deferred") totals.commissionPending += Number(row.commission_amount || 0);
      if (effective === "payable") totals.commissionPayable += Number(row.commission_amount || 0);
      if (row.referral_code) {
        rowFor(codeMap, String(row.referral_code)).commission += Number(row.commission_amount || 0);
      }
    }

    return {
      ready: true,
      totals,
      bySource: [...sourceMap.values()].sort((a, b) => b.attributed - a.attributed),
      byCode: [...codeMap.values()].sort((a, b) => b.paid - a.paid || b.attributed - a.attributed),
      commissions: (commissions.data ?? []) as Record<string, unknown>[],
    };
  } catch {
    return empty;
  }
}

/** إلغاء/استرداد اشتراك طالب يلغي عمولته غير المصروفة؛ المصروفة لا تُمس. */
export async function cancelUnpaidCommissionsForStudent(
  studentUserId: string,
  reason: string
): Promise<number> {
  try {
    const payload = {
      status: "cancelled",
      cancel_reason: reason.slice(0, 120),
      updated_at: new Date().toISOString(),
    };
    let { data, error } = await table("growth_commissions")
      .update(payload)
      .eq("student_user_id", studentUserId)
      .in("status", ["pending", "approved"])
      .select("id");
    if (error) {
      const retry = await table("growth_commissions")
        .update({ status: "cancelled", updated_at: payload.updated_at })
        .eq("student_user_id", studentUserId)
        .in("status", ["pending", "approved"])
        .select("id");
      data = retry.data;
      error = retry.error;
    }
    return error ? 0 : (data?.length ?? 0);
  } catch {
    return 0;
  }
}
