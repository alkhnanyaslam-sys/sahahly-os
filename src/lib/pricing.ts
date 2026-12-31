/**
 * أسعار المنصة في مكان واحد، ومطابقة لباقات الصفحة الرئيسية.
 *
 * المنصة هي اللي بتحصّل من المدرس ومن الطالب، والاتفاق بيتم على واتساب فقط:
 * مفيش بوابة دفع على الموقع ومفيش سحب تلقائي من أي بطاقة.
 *
 * الأرقام هنا fallback بس: المصدر الحي الواحد هو billing_plans في
 * القاعدة عبر live-pricing.ts، وأي شاشة بتعرض سعر تقرأ منه. الأرقام
 * دي بتظهر بس لو القاعدة مش متاحة، عشان ما نعرضش سعر غلط.
 */

import { currencyLabel } from "@/lib/platform-settings-core";

export interface PriceTier {
  id: string;
  name: string;
  /** سعر القائمة الحقيقي. */
  monthly: number;
  yearly: number | null;
  /** سعر إطلاق عرض التأسيس بلا كود، وسعر برومو أول دفعة، وعمولة ثابتة. */
  launch?: number | null;
  promo?: number | null;
  commission?: number | null;
  note?: string;
  /** السعر بيتفق عليه في الحالة دي، فمفيش رقم بيتعرض. */
  onRequest?: boolean;
}

export const TEACHER_TIERS: PriceTier[] = [
  { id: "starter", name: "البداية", monthly: 499, yearly: 4990 },
  { id: "pro", name: "الاحتراف", monthly: 1299, yearly: 12990 },
  { id: "center", name: "السنتر والمؤسسات", monthly: 0, yearly: null, onRequest: true, note: "السعر بالاتفاق" },
];

export const STUDENT_TIERS: PriceTier[] = [
  { id: "free", name: "الباقة المجانية", monthly: 0, yearly: null },
  { id: "smart", name: "المذاكرة الذكية", monthly: 129, yearly: null, launch: 109, promo: 99, commission: 20 },
  { id: "camp", name: "معسكر التفوق", monthly: 249, yearly: null, launch: 219, promo: 199, commission: 40 },
];

/** عرض التأسيس الافتراضي؛ الحي من platform_settings ويديره المالك. */
export const FOUNDING_OFFER = {
  enabled: true,
  endsAt: "2027-01-31T21:59:59.000Z",
  studentCap: 500,
  foundingRenewalSmart: 109,
  foundingLockMonths: 6,
} as const;

export interface FoundingOffer {
  enabled: boolean;
  endsAt: string | null;
  studentCap: number | null;
  claimed: number;
  active: boolean;
  remaining: number | null;
}

export function foundingOfferSentence(offer?: FoundingOffer | null): string {
  const renewal = `تجديد الذكية المقفل ${egp(FOUNDING_OFFER.foundingRenewalSmart)} جنيهًا`;
  if (!offer?.active) {
    return `عرض التأسيس خلص، وسعر الإطلاق بلا كود و${renewal} ميزتا تأسيس مؤقتتان وبعدهما سعر القائمة، ما عدا تجديد فوج التأسيس داخل مدة قفله. البرومو دائم لأول دفعة حتى بعد انتهاء عرض التأسيس.`;
  }
  const end = offer.endsAt
    ? new Date(offer.endsAt).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" })
    : null;
  const cap = offer.studentCap ? `لأول ${offer.studentCap} طالب مدفوع` : "لعدد محدود";
  return `عرض التأسيس ${cap}${end ? ` أو حتى ${end}` : ""} أيهما أول: سعر الإطلاق بلا كود و${renewal} لمدة ${FOUNDING_OFFER.foundingLockMonths} شهور ميزتا تأسيس مؤقتتان وبعدهما سعر القائمة فعلًا. البرومو دائم لأول دفعة حتى بعد انتهاء عرض التأسيس.`;
}

/** أوراق التصحيح الإضافية: 500 ورقة بـ149 جنيهًا. */
export const EXTRA_PAPERS = { papers: 500, price: 149 } as const;

/**
 * تسعير إضافة الفيديو كما قرره إسلام في 2026-12-31: سعر الباقة لوحده،
 * وصفر مقعد مشمول، وكل طالب فيديو بسعر مقعد منفصل فوق الباقة.
 * دي قيم fallback بس؛ المصدر الحي هو video_settings عبر live-pricing.ts.
 */
export interface VideoPricing {
  basePrice: number;
  listPrice: number;
  launchOffer: boolean;
  includedSeats: number;
  seatPrice: number;
  reactivationPrice: number;
}

export const FALLBACK_VIDEO_PRICING: VideoPricing = {
  basePrice: 1499,
  listPrice: 1799,
  launchOffer: true,
  includedSeats: 0,
  seatPrice: 30,
  reactivationPrice: 20,
};

/** جملة تسعير الفيديو الواحدة لكل الشاشات والكتالوجات والمساعدات. */
export function videoPricingSentence(
  video: VideoPricing = FALLBACK_VIDEO_PRICING,
  currency = "EGP"
): string {
  const unit = currencyLabel(currency);
  const current = video.launchOffer ? video.basePrice : video.listPrice;
  const launch = video.launchOffer
    ? ` بدل ${egp(video.listPrice)} ${unit} في عرض الإطلاق`
    : "";
  const seats =
    video.includedSeats === 0
      ? `من غير أي مقعد مشمول؛ كل طالب فيديو بـ${egp(video.seatPrice)} ${unit} فوق سعر الباقة`
      : `وتشمل ${egp(video.includedSeats)} مقعد، وكل طالب فوقهم بـ${egp(video.seatPrice)} ${unit}`;
  return `قسم الفيديو إضافة لباقة الاحتراف بـ${egp(current)} ${unit} شهريًا${launch}، ${seats}.`;
}

/** باقة ترم الطالب: قائمة 599، إطلاق 499، برومو أول دفعة 449. */
export const STUDENT_TERM = {
  planId: "smart", name: "المذاكرة الذكية — ترم", price: 599,
  launch: 499, promo: 449, commission: 60, days: 180,
} as const;

export type PayerKind = "teacher" | "student";

/** رقم بصيغة لاتينية بفاصلة آلاف، زي باقي أرقام الواجهة. */
export function egp(amount: number): string {
  return amount.toLocaleString("en-US");
}

/** سعر الباقة كما يتكتب على أي شاشة: رقم، أو «بالاتفاق» للباقات اللي سعرها بيتفق عليه. */
export function tierPriceLabel(tier: PriceTier, currency = "EGP"): string {
  if (tier.onRequest) return "بالاتفاق";
  if (tier.monthly === 0) return "مجاناً";
  return `${egp(tier.monthly)} ${currencyLabel(currency)} / شهر`;
}

export function tiersFor(kind: PayerKind): PriceTier[] {
  return kind === "teacher" ? TEACHER_TIERS : STUDENT_TIERS;
}

/** أقل سعر مدفوع في الباقة — بيفيد أي شاشة عايزة رقم واحد مختصر. */
export function entryPrice(kind: PayerKind): number {
  const paid = tiersFor(kind).filter((tier) => tier.monthly > 0);
  return paid.length > 0 ? Math.min(...paid.map((tier) => tier.monthly)) : 0;
}

/**
 * جملة السعر الجاهزة لرسالة واتساب أو لشاشة الاشتراك.
 * المعامل الثاني محفوظ للتوافق مع النداءات القديمة ومش بيغيّر حاجة.
 */
export interface PricingShape {
  teacher: PriceTier[];
  student: PriceTier[];
  term: { price: number; days: number; launch?: number | null; promo?: number | null; commission?: number | null };
  foundingOffer?: FoundingOffer;
  extraPapers: { papers: number; price: number };
  video: VideoPricing;
}

export const FALLBACK_PRICING: PricingShape = {
  teacher: TEACHER_TIERS,
  student: STUDENT_TIERS,
  term: { price: STUDENT_TERM.price, days: STUDENT_TERM.days, launch: STUDENT_TERM.launch, promo: STUDENT_TERM.promo, commission: STUDENT_TERM.commission },
  extraPapers: { papers: EXTRA_PAPERS.papers, price: EXTRA_PAPERS.price },
  video: FALLBACK_VIDEO_PRICING,
};

/** جملة السعر من شكل أسعار معطى — الحي من live-pricing أو fallback. */
export function priceSentenceFrom(
  kind: PayerKind,
  pricing: PricingShape,
  currency = "EGP"
): string {
  const unit = currencyLabel(currency);
  if (kind === "teacher") {
    const starter = pricing.teacher.find((tier) => tier.id === "starter");
    const pro = pricing.teacher.find((tier) => tier.id === "pro");
    return [
      `باقات المدرس: البداية ${egp(starter?.monthly ?? 0)} ${unit} في الشهر (أو ${egp(starter?.yearly ?? 0)} في السنة)،`,
      `الاحتراف ${egp(pro?.monthly ?? 0)} ${unit} في الشهر (أو ${egp(pro?.yearly ?? 0)} في السنة)،`,
      "والسنتر والمؤسسات السعر بالاتفاق.",
      videoPricingSentence(pricing.video, currency),
      `ولو محتاج أوراق تصحيح زيادة: ${pricing.extraPapers.papers} ورقة بـ${pricing.extraPapers.price} ${unit}.`,
    ].join(" ");
  }
  // من الشكل الحي الممرر (billing_plans) مش من ثوابت fallback: تغيير
  // المالك لسعر المعسكر/الترم لازم يسمع في الجملة زي ما بيسمع في البطاقات.
  const smart = pricing.student.find((tier) => tier.id === "smart");
  const camp = pricing.student.find((tier) => tier.id === "camp");
  const offer = pricing.foundingOffer;
  const smartNow = offer?.active && smart?.launch ? smart.launch : smart?.monthly ?? 0;
  const termNow = offer?.active && pricing.term.launch ? pricing.term.launch : pricing.term.price;
  const campNow = offer?.active && camp?.launch ? camp.launch : camp?.monthly ?? 0;
  return [
    "باقات الطالب: الباقة المجانية،",
    `المذاكرة الذكية سعر قائمتها ${egp(smart?.monthly ?? 0)} ${unit} شهريًا والساري ${egp(smartNow)}، أو الترم قائمته ${egp(pricing.term.price)} والساري ${egp(termNow)} (${pricing.term.days} يوم)،`,
    `ومعسكر التفوق قائمته ${egp(camp?.monthly ?? 0)} والساري ${egp(campNow)} شهريًا.`,
    `بكود مدرس على أول دفعة دائمًا حتى بعد انتهاء عرض التأسيس: الذكية ${egp(smart?.promo ?? 99)} والترم ${egp(pricing.term.promo ?? 449)} والمعسكر ${egp(camp?.promo ?? 199)} ${unit}.`,
    foundingOfferSentence(offer),
  ].join(" ");
}

/** جملة البرومو الرسمية من ثوابت fallback؛ الشاشات الحية تمرر أسعارها. */
export function promoSentence(
  smart = STUDENT_TIERS.find((t) => t.id === "smart"),
  camp = STUDENT_TIERS.find((t) => t.id === "camp"),
  term: PricingShape["term"] = FALLBACK_PRICING.term
): string {
  return `البرومو دائم لأول دفعة حتى بعد انتهاء عرض التأسيس، وبكود مدرسك على أول دفعة بس: المذاكرة الذكية ${smart?.promo ?? 0} جنيهًا بدل قائمة ${smart?.monthly ?? 0}، والترم ${term.promo ?? 0} بدل ${term.price}، ومعسكر التفوق ${camp?.promo ?? 0} بدل ${camp?.monthly ?? 0}. عمولة مدرسك ثابتة ${smart?.commission ?? 0} أو ${term.commission ?? 0} أو ${camp?.commission ?? 0} جنيهًا حسب الباقة، وتتصرف بعد إكمال أول شهر أو انتهاء فترة استرداد الترم، وتتلغي لو الاشتراك اتلغى أو اتسترد قبل صرفها. مفيش خصم ولا عمولة على التجديدات.`;
}
export const PROMO_SENTENCE = promoSentence();
