import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import {
  EXTRA_PAPERS,
  FALLBACK_VIDEO_PRICING,
  FOUNDING_OFFER,
  STUDENT_TERM,
  STUDENT_TIERS,
  TEACHER_TIERS,
  priceSentenceFrom,
  type PayerKind,
  type FoundingOffer,
  type PriceTier,
  type VideoPricing,
} from "@/lib/pricing";

/**
 * مصدر الأسعار الحي الواحد: billing_plans في القاعدة (المالك بيغيّرها
 * من لوحته) هي المرجع لكل شاشة بتعرض سعر — باقات، معسكر، لاندنج،
 * أسعار، تفعيل، شروط، أسئلة شائعة. pricing.ts بقى fallback بس لو
 * القاعدة مش متاحة، عشان ما نعرضش سعر غلط ولا الصفحة تقع.
 * الكاش 5 دقائق بوسم، ومسار حفظ أسعار المالك بيبطله فورًا.
 * عند تشبع القاعدة: مهلة 1.5 ثانية وآخر أسعار سليمة معروفة تتخدم
 * فورًا بدل تعليق الصفحة 4 ثوانٍ أو رمي خطأ داخل الكاش كل طلب.
 */

export const BILLING_PLANS_TAG = "billing-plans";

export interface LivePricing {
  teacher: PriceTier[];
  student: PriceTier[];
  term: { price: number; days: number; launch?: number | null; promo?: number | null; commission?: number | null };
  extraPapers: { papers: number; price: number };
  video: VideoPricing;
  foundingOffer: FoundingOffer;
  fromDb: boolean;
}

interface PlanRow {
  audience: string;
  code: string;
  price_amount: number | string;
  launch_price_amount?: number | string | null;
  promo_price_amount?: number | string | null;
  commission_amount?: number | string | null;
  duration_days: number;
  price_on_request: boolean | null;
}

const FALLBACK_OFFER: FoundingOffer = {
  enabled: FOUNDING_OFFER.enabled,
  endsAt: FOUNDING_OFFER.endsAt,
  studentCap: FOUNDING_OFFER.studentCap,
  claimed: 0,
  active: true,
  remaining: FOUNDING_OFFER.studentCap,
};

const FALLBACK: LivePricing = {
  teacher: TEACHER_TIERS,
  student: STUDENT_TIERS,
  term: { price: STUDENT_TERM.price, days: STUDENT_TERM.days, launch: STUDENT_TERM.launch, promo: STUDENT_TERM.promo, commission: STUDENT_TERM.commission },
  extraPapers: { papers: EXTRA_PAPERS.papers, price: EXTRA_PAPERS.price },
  video: FALLBACK_VIDEO_PRICING,
  foundingOffer: FALLBACK_OFFER,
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
      launch: monthly?.launch_price_amount != null ? Number(monthly.launch_price_amount) : tier.launch,
      promo: monthly?.promo_price_amount != null ? Number(monthly.promo_price_amount) : tier.promo,
      commission: monthly?.commission_amount != null ? Number(monthly.commission_amount) : tier.commission,
      onRequest: monthly?.price_on_request === true ? true : tier.onRequest,
    };
  });
}

async function fetchLivePricing(): Promise<LivePricing> {
  const admin = createAdminClient();
  const [{ data, error }, settingsResult, claimedResult, videoResult] = await Promise.all([
    admin
      .from("billing_plans")
      .select("audience, code, price_amount, launch_price_amount, promo_price_amount, commission_amount, duration_days, price_on_request")
      .eq("is_active", true)
      .abortSignal(AbortSignal.timeout(1_500)),
    (admin.from("platform_settings") as any)
      .select("founding_offer_enabled, founding_offer_ends_at, founding_offer_student_cap")
      .eq("id", 1)
      .abortSignal(AbortSignal.timeout(1_500))
      .maybeSingle(),
    (admin.from("founding_offer_claims") as any)
      .select("subject_id", { count: "exact", head: true })
      .abortSignal(AbortSignal.timeout(1_500)),
    (admin.from("video_settings") as any)
      .select("base_price, list_price, launch_offer, included_seats, extra_seat_price, reactivation_price")
      .eq("id", 1)
      .abortSignal(AbortSignal.timeout(1_500))
      .maybeSingle(),
  ]);
  if (error || !data?.length) throw new Error("billing_plans unavailable");
  const rows = data as PlanRow[];
  const termRow = rows.find(
    (r) => r.audience === "student" && r.code === "smart" && r.duration_days > 31
  );
  const settings = settingsResult.data as Record<string, unknown> | null;
  const enabled = settings ? settings.founding_offer_enabled !== false : true;
  const endsAt = settings?.founding_offer_ends_at ? String(settings.founding_offer_ends_at) : FALLBACK_OFFER.endsAt;
  const studentCap = settings?.founding_offer_student_cap != null
    ? Number(settings.founding_offer_student_cap)
    : FALLBACK_OFFER.studentCap;
  const claimed = claimedResult.count ?? 0;
  const videoRow = videoResult.data as Record<string, unknown> | null;
  const video: VideoPricing = videoRow
    ? {
        basePrice: Number(videoRow.base_price ?? FALLBACK_VIDEO_PRICING.basePrice),
        listPrice: Number(videoRow.list_price ?? FALLBACK_VIDEO_PRICING.listPrice),
        launchOffer: videoRow.launch_offer !== false,
        includedSeats: Number(videoRow.included_seats ?? 0),
        seatPrice: Number(videoRow.extra_seat_price ?? FALLBACK_VIDEO_PRICING.seatPrice),
        reactivationPrice: Number(
          videoRow.reactivation_price ?? FALLBACK_VIDEO_PRICING.reactivationPrice
        ),
      }
    : FALLBACK_VIDEO_PRICING;
  const active = enabled
    && (!endsAt || Date.parse(endsAt) > Date.now())
    && (studentCap == null || claimed < studentCap);
  return {
    teacher: mergeTiers(TEACHER_TIERS, rows, "teacher"),
    student: mergeTiers(STUDENT_TIERS, rows, "student"),
    term: termRow
      ? {
          price: Number(termRow.price_amount),
          days: termRow.duration_days,
          launch: termRow.launch_price_amount != null ? Number(termRow.launch_price_amount) : STUDENT_TERM.launch,
          promo: termRow.promo_price_amount != null ? Number(termRow.promo_price_amount) : STUDENT_TERM.promo,
          commission: termRow.commission_amount != null ? Number(termRow.commission_amount) : STUDENT_TERM.commission,
        }
      : FALLBACK.term,
    extraPapers: FALLBACK.extraPapers,
    video,
    foundingOffer: {
      enabled, endsAt, studentCap, claimed, active,
      remaining: studentCap == null ? null : Math.max(0, studentCap - claimed),
    },
    fromDb: true,
  };
}

interface PricingSnapshot {
  pricing: LivePricing;
  ok: boolean;
  at: number;
}

let lastGoodPricing: PricingSnapshot | null = null;
let pricingRetryInFlight: Promise<PricingSnapshot> | null = null;

async function fetchPricingSnapshot(): Promise<PricingSnapshot> {
  try {
    const pricing = await fetchLivePricing();
    const snapshot = { pricing, ok: true, at: Date.now() };
    lastGoodPricing = snapshot;
    return snapshot;
  } catch {
    return {
      pricing: lastGoodPricing?.pricing ?? FALLBACK,
      ok: false,
      at: Date.now(),
    };
  }
}

const cachedLivePricing = unstable_cache(fetchPricingSnapshot, ["live-pricing-v3-video-seats"], {
  revalidate: 300,
  tags: [BILLING_PLANS_TAG],
});

/** الأسعار السارية دلوقتي — من القاعدة، أو آخر أسعار سليمة عند أي فشل. */
export async function livePricing(): Promise<LivePricing> {
  let snapshot: PricingSnapshot;
  try {
    snapshot = await cachedLivePricing();
  } catch {
    snapshot = { pricing: lastGoodPricing?.pricing ?? FALLBACK, ok: false, at: 0 };
  }
  if (snapshot.ok) {
    if (!lastGoodPricing || snapshot.at >= lastGoodPricing.at) {
      lastGoodPricing = snapshot;
    }
    return snapshot.pricing;
  }
  if (lastGoodPricing && lastGoodPricing.at > snapshot.at) {
    return lastGoodPricing.pricing;
  }
  if (Date.now() - snapshot.at < 15_000) return snapshot.pricing;
  pricingRetryInFlight ??= fetchPricingSnapshot().finally(() => {
    pricingRetryInFlight = null;
  });
  return (await pricingRetryInFlight).pricing;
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
