import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import {
  EXTRA_PAPERS,
  STUDENT_TERM,
  STUDENT_TIERS,
  TEACHER_TIERS,
  priceSentenceFrom,
  type PayerKind,
  type PriceTier,
} from "@/lib/pricing";

/**
 * مصدر الأسعار الحي الواحد: billing_plans في القاعدة (المالك بيغيّرها
 * من لوحته) هي المرجع لكل شاشة بتعرض سعر — باقات، معسكر، لاندنج،
 * أسعار، تفعيل، شروط، أسئلة شائعة. pricing.ts بقى fallback بس لو
 * القاعدة مش متاحة، عشان ما نعرضش سعر غلط ولا الصفحة تقع.
 * الكاش 30 ثانية بوسم، ومسار حفظ أسعار المالك بيبطله فورًا.
 */

export const BILLING_PLANS_TAG = "billing-plans";

export interface LivePricing {
  teacher: PriceTier[];
  student: PriceTier[];
  term: { price: number; days: number };
  extraPapers: { papers: number; price: number };
  fromDb: boolean;
}

interface PlanRow {
  audience: string;
  code: string;
  price_amount: number | string;
  duration_days: number;
  price_on_request: boolean | null;
}

const FALLBACK: LivePricing = {
  teacher: TEACHER_TIERS,
  student: STUDENT_TIERS,
  term: { price: STUDENT_TERM.price, days: STUDENT_TERM.days },
  extraPapers: { papers: EXTRA_PAPERS.papers, price: EXTRA_PAPERS.price },
  fromDb: false,
};

function mergeTiers(base: PriceTier[], rows: PlanRow[], audience: string): PriceTier[] {
  return base.map((tier) => {
    const mine = rows.filter((r) => r.audience === audience && r.code === tier.id);
    if (!mine.length) return tier;
    const monthly = mine.find((r) => r.duration_days <= 31);
    const yearly = mine.find((r) => r.duration_days >= 300);
    return {
      ...tier,
      monthly: monthly ? Number(monthly.price_amount) : tier.monthly,
      yearly: yearly ? Number(yearly.price_amount) : tier.yearly,
      onRequest: monthly?.price_on_request === true ? true : tier.onRequest,
    };
  });
}

async function fetchLivePricing(): Promise<LivePricing> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("billing_plans")
    .select("audience, code, price_amount, duration_days, price_on_request")
    .eq("is_active", true)
    .abortSignal(AbortSignal.timeout(4000));
  if (error || !data?.length) throw new Error("billing_plans unavailable");
  const rows = data as PlanRow[];
  const termRow = rows.find(
    (r) => r.audience === "student" && r.code === "smart" && r.duration_days > 31
  );
  return {
    teacher: mergeTiers(TEACHER_TIERS, rows, "teacher"),
    student: mergeTiers(STUDENT_TIERS, rows, "student"),
    term: termRow
      ? { price: Number(termRow.price_amount), days: termRow.duration_days }
      : FALLBACK.term,
    extraPapers: FALLBACK.extraPapers,
    fromDb: true,
  };
}

const cachedLivePricing = unstable_cache(fetchLivePricing, ["live-pricing-v1"], {
  revalidate: 30,
  tags: [BILLING_PLANS_TAG],
});

/** الأسعار السارية دلوقتي — من القاعدة، أو fallback pricing.ts عند أي فشل. */
export async function livePricing(): Promise<LivePricing> {
  try {
    return await cachedLivePricing();
  } catch {
    return FALLBACK;
  }
}

/** جملة سعر حية لرسالة واتساب أو شاشة اشتراك. */
export async function livePriceSentence(
  kind: PayerKind,
  currency = "EGP"
): Promise<string> {
  const pricing = await livePricing();
  return priceSentenceFrom(kind, pricing, currency);
}

/** سعر باقة واحدة حي (شهري) — زي زر المعسكر. */
export async function liveTierPrice(
  kind: PayerKind,
  tierId: string
): Promise<number | null> {
  const pricing = await livePricing();
  const tier = pricing[kind].find((t) => t.id === tierId);
  return tier && !tier.onRequest ? tier.monthly : null;
}
