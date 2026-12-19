/**
 * أسعار المنصة في مكان واحد، ومطابقة لباقات الصفحة الرئيسية.
 *
 * المنصة هي اللي بتحصّل من المدرس ومن الطالب، والاتفاق بيتم على واتساب فقط:
 * مفيش بوابة دفع على الموقع ومفيش سحب تلقائي من أي بطاقة.
 *
 * أي رقم سعر في المنتج لازم يقرأ من هنا — مفيش رقم مكتوب في أي شاشة لوحده.
 */

export interface PriceTier {
  id: string;
  name: string;
  monthly: number;
  yearly: number | null;
  note?: string;
}

export const TEACHER_TIERS: PriceTier[] = [
  { id: "starter", name: "البداية", monthly: 350, yearly: 3500 },
  { id: "pro", name: "الاحتراف", monthly: 750, yearly: 7500 },
  { id: "center", name: "السنتر والمؤسسات", monthly: 1500, yearly: null, note: "أو باقة مخصصة بالاتفاق" },
];

export const STUDENT_TIERS: PriceTier[] = [
  { id: "free", name: "الباقة المجانية", monthly: 0, yearly: null },
  { id: "smart", name: "المذاكرة الذكية", monthly: 70, yearly: null },
  { id: "camp", name: "معسكر التفوق", monthly: 120, yearly: null },
];

/** أوراق التصحيح الإضافية: 500 ورقة بـ100 جنيه. */
export const EXTRA_PAPERS = { papers: 500, price: 100 } as const;

export type PayerKind = "teacher" | "student";

/** رقم بصيغة لاتينية بفاصلة آلاف، زي باقي أرقام الواجهة. */
export function egp(amount: number): string {
  return amount.toLocaleString("en-US");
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
export function priceSentence(kind: PayerKind, _trialEndsAt?: string | Date | null): string {
  if (kind === "teacher") {
    return [
      "باقات المدرس: البداية 350 جنيه في الشهر (أو 3,500 في السنة)،",
      "الاحتراف 750 جنيه في الشهر (أو 7,500 في السنة)،",
      "والسنتر والمؤسسات 1,500 جنيه في الشهر أو باقة مخصصة بالاتفاق.",
      `ولو محتاج أوراق تصحيح زيادة: ${EXTRA_PAPERS.papers} ورقة بـ${EXTRA_PAPERS.price} جنيه.`,
    ].join(" ");
  }
  const smart = STUDENT_TIERS.find((tier) => tier.id === "smart");
  const camp = STUDENT_TIERS.find((tier) => tier.id === "camp");
  return [
    "باقات الطالب: الباقة المجانية،",
    `المذاكرة الذكية ${egp(smart?.monthly ?? 0)} جنيه في الشهر،`,
    `ومعسكر التفوق ${egp(camp?.monthly ?? 0)} جنيه في الشهر.`,
  ].join(" ");
}
