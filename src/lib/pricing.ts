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
  monthly: number;
  yearly: number | null;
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
  { id: "smart", name: "المذاكرة الذكية", monthly: 99, yearly: null },
  { id: "camp", name: "معسكر التفوق", monthly: 149, yearly: null },
];

/** أوراق التصحيح الإضافية: 500 ورقة بـ149 جنيهًا. */
export const EXTRA_PAPERS = { papers: 500, price: 149 } as const;

/** باقة ترم الطالب: صلاحيات «المذاكرة الذكية» لترم كامل بسعر مقدم.
 * 449/180 يوم ≈ 75 جنيهًا شهريًا — أوفر من الشهري 99، وفي نطاق سوق
 * بنوك الأسئلة (400–600 حتى الامتحان) بلا إفراط ولا تفريط. */
export const STUDENT_TERM = { planId: "smart", name: "المذاكرة الذكية — ترم", price: 449, days: 180 } as const;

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
  term: { price: number; days: number };
  extraPapers: { papers: number; price: number };
}

export const FALLBACK_PRICING: PricingShape = {
  teacher: TEACHER_TIERS,
  student: STUDENT_TIERS,
  term: { price: STUDENT_TERM.price, days: STUDENT_TERM.days },
  extraPapers: { papers: EXTRA_PAPERS.papers, price: EXTRA_PAPERS.price },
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
      `ولو محتاج أوراق تصحيح زيادة: ${pricing.extraPapers.papers} ورقة بـ${pricing.extraPapers.price} ${unit}.`,
    ].join(" ");
  }
  // من الشكل الحي الممرر (billing_plans) مش من ثوابت fallback: تغيير
  // المالك لسعر المعسكر/الترم لازم يسمع في الجملة زي ما بيسمع في البطاقات.
  const smart = pricing.student.find((tier) => tier.id === "smart");
  const camp = pricing.student.find((tier) => tier.id === "camp");
  return [
    "باقات الطالب: الباقة المجانية،",
    `المذاكرة الذكية ${egp(smart?.monthly ?? 0)} ${unit} في الشهر أو ${egp(pricing.term.price)} ${unit} للترم (${pricing.term.days} يوم)،`,
    `ومعسكر التفوق ${egp(camp?.monthly ?? 0)} ${unit} في الشهر.`,
  ].join(" ");
}
