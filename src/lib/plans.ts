/**
 * باقات المدرس وباقات الطالب كما كتبها صاحب المنتج، بنفس الأسعار وبنفس نقاط المميزات.
 * الأسعار نفسها بتتقرا من pricing.ts، والصفحة دي بتضيف الجمهور والمميزات والزرار.
 */

import { FALLBACK_PRICING, egp, type PricingShape } from "@/lib/pricing";
import { PLAN_LIMITS, STUDENT_LIMITS } from "@/lib/plan-limits";
import { currencyLabel } from "@/lib/platform-settings-core";

const teacherTier = (pricing: PricingShape, id: string) => {
  const tier = pricing.teacher.find((item) => item.id === id);
  if (!tier) throw new Error(`Unknown teacher tier: ${id}`);
  return tier;
};

const studentTier = (pricing: PricingShape, id: string) => {
  const tier = pricing.student.find((item) => item.id === id);
  if (!tier) throw new Error(`Unknown student tier: ${id}`);
  return tier;
};

export interface Plan {
  id: string;
  name: string;
  audience: string;
  pitch: string;
  price: string;
  priceNote?: string;
  yearly?: string;
  /** سطر الحدود الأساسية اللي المدرس بيشتريها: طلاب وأوراق. */
  limits?: string;
  popular?: boolean;
  features: string[];
  cta: { label: string; href: string; external?: boolean };
}

/**
 * وحدة العملة من إعدادات المنصة (الافتراضي جنيه). الأرقام ثابتة،
 * والوحدة المعروضة هي اللي بتتغير. التفعيل دايمًا عبر واتساب —
 * مفيش بوابة دفع على المنصة.
 */
export function teacherPlanNote(currency = "EGP", pricing: PricingShape = FALLBACK_PRICING): string {
  return `لو احتجت أوراق تصحيح إضافية في أي شهر، تقدر تضيف ${pricing.extraPapers.papers} ورقة بـ ${pricing.extraPapers.price} ${currencyLabel(currency)} فقط. التفعيل عبر واتساب.`;
}

export const TEACHER_PLAN_NOTE = teacherPlanNote();

export const STUDENT_PLAN_NOTE =
  `الأسعار شهرية أو ترم للمذاكرة الذكية، والتفعيل عبر واتساب بعد ما تعمل حسابك — مفيش بوابة دفع.`;

export function teacherPlans(currency = "EGP", pricing: PricingShape = FALLBACK_PRICING): Plan[] {
  const unit = currencyLabel(currency);
  return [
  {
    id: "starter",
    name: "البداية",
    audience: "للمدرس الفردي والمجموعات الصغيرة",
    pitch: "مناسبة ليك لو بتبدأ تنظم شغلك وتستغنى عن الدفاتر الورقية.",
    price: egp(teacherTier(pricing, "starter").monthly),
    limits: `${PLAN_LIMITS.starter.maxActiveStudents} طالب نشط · ${PLAN_LIMITS.starter.maxPapersPerMonth} ورقة تصحيح شهريًا`,
    priceNote: `${unit} / شهريًا`,
    yearly: `أو ${egp(teacherTier(pricing, "starter").yearly ?? 0)} ${unit} سنويًا — شهرين مجانًا`,
    features: [
      `حتى ${PLAN_LIMITS.starter.maxActiveStudents} طالب نشط.`,
      "تسجيل الحضور والغياب بالكود.",
      "إدارة الاشتراكات وتسجيل الدفع كاش من لوحة المدرس.",
      `تصحيح حتى ${PLAN_LIMITS.starter.maxPapersPerMonth} ورقة شهريًا بالنظام.`,
      "مولّد الامتحانات (3 نماذج أ، ب، ج) من بنك الأسئلة.",
    ],
    cta: { label: "اعمل حساب وفعّل المجانية الدائمة", href: "/signup" },
  },
  {
    id: "pro",
    name: "الاحتراف",
    audience: "للمدرس المشهور",
    pitch: "كل أدوات النظام مفتوحة عشان توفر وقتك ووقت فريقك وتتابع مستوى كل طالب بدقة.",
    price: egp(teacherTier(pricing, "pro").monthly),
    limits: `${PLAN_LIMITS.pro.maxActiveStudents} طالب نشط · ${PLAN_LIMITS.pro.maxPapersPerMonth?.toLocaleString("en-US")} ورقة تصحيح شهريًا`,
    priceNote: `${unit} / شهريًا`,
    yearly: `أو ${egp(teacherTier(pricing, "pro").yearly ?? 0)} ${unit} سنويًا — شهرين مجانًا`,
    popular: true,
    features: [
      `حتى ${PLAN_LIMITS.pro.maxActiveStudents} طالب نشط.`,
      `تصحيح حتى ${PLAN_LIMITS.pro.maxPapersPerMonth?.toLocaleString("en-US")} ورقة شهريًا بالنظام.`,
      "تحليل نقاط الضعف لكل مجموعة ولكل درس.",
      "تقارير شهرية جاهزة للطباعة لكل طالب.",
      "رسائل واتساب جاهزة بضغطة زر للغياب والنتائج.",
      "أولوية في الدعم الفني عبر واتساب.",
    ],
    cta: { label: "اعمل حساب وفعّل المجانية الدائمة", href: "/signup" },
  },
  {
    id: "center",
    name: "السنتر والمؤسسات",
    audience: "للسناتر الكبيرة والمدرسين أصحاب الأعداد الضخمة",
    pitch: "نفس النظام بسعة استيعابية مفتوحة، للمدرسين اللي عندهم أعداد طلاب ضخمة.",
    price: "بالاتفاق",
    limits: "طلاب بلا حد · سعة تصحيح حسب الاتفاق",
    priceNote: "السعر بيتفق عليه",
    yearly: "أو تواصل معنا لتخصيص باقة",
    features: [
      "عدد غير محدود من الطلاب.",
      "سعة تصحيح مفتوحة (حسب الاتفاق).",
      "استيراد بيانات الطلاب من ملف Excel/CSV.",
      "دعم فني مباشر طوال أيام الأسبوع.",
    ],
    cta: { label: "كلّمنا على واتساب", href: "whatsapp-teacher", external: true },
  },
  ];
}

export const TEACHER_PLANS: Plan[] = teacherPlans();

export function studentPlans(currency = "EGP", pricing: PricingShape = FALLBACK_PRICING): Plan[] {
  const unit = currencyLabel(currency);
  return [
  {
    id: "free",
    name: "الباقة المجانية",
    audience: "دائمة بحدودها — تتفعّل مرة واحدة لكل حساب",
    pitch: "باقة مجانية دائمة بحدودها، تتفعّل مرة واحدة عند إنشاء حسابك وبعدها ما تظهرش تاني كخيار تفعيل. ولما تحتاج طاقة أكبر اختار الباقة اللي تناسبك.",
    price: "مجاناً",
    features: [
      `تلخيص ${STUDENT_LIMITS.free.filesPerMonth} ملف PDF فقط (مرة واحدة عند التسجيل).`,
      `توليد ${STUDENT_LIMITS.free.quizzesPerMonth} كويزات من مذكراتك شهريًا.`,
      `كويزات بنك الأسئلة الجاهزة (بحد أقصى ${STUDENT_LIMITS.free.bankQuizzesPerDay} كويز يوميًا).`,
      `جدول المراجعة الذكي نشط لآخر ${STUDENT_LIMITS.free.mistakesVisible} أخطاء فقط.`,
      "خطة واحدة تجريبية لما قبل الامتحان.",
    ],
    cta: { label: "اعمل حساب مجاني", href: "/student/signup" },
  },
  {
    id: "smart",
    name: "المذاكرة الذكية",
    audience: "لمذاكرة منتظمة على مدار الشهر",
    pitch: "لمذاكرة منتظمة على مدار الشهر: تلخيص واختبارات ومراجعة متباعدة لكل المواد.",
    price: egp(studentTier(pricing, "smart").monthly),
    priceNote: `${unit} / شهريًا`,
    yearly: `أو ${egp(pricing.term.price)} ${unit} للترم كامل (${pricing.term.days} يوم)`,
    features: [
      `تلخيص حتى ${STUDENT_LIMITS.smart.filesPerMonth} ملفات PDF شهريًا (بحد أقصى ${STUDENT_LIMITS.smart.pdfPagesPerFile} صفحة للملف).`,
      `توليد حتى ${STUDENT_LIMITS.smart.quizzesPerMonth} كويز شهريًا من مذكراتك (${STUDENT_LIMITS.smart.questionsPerQuiz} أسئلة للكويز).`,
      "كويزات بنك الأسئلة الجاهزة مفتوحة بلا حدود.",
      "جدول المراجعة المتباعد نشط بالكامل لكل المواد.",
      "حتى 3 خطط مذاكرة لما قبل الامتحان في الشهر.",
    ],
    cta: { label: "ابدأ بالمذاكرة الذكية", href: "/student/signup" },
  },
  {
    id: "camp",
    name: "معسكر التفوق",
    audience: "لأيام المراجعة الأخيرة قبل الامتحان",
    pitch: "للمراجعة النهائية قبل الامتحان: ملفات أكبر، كويزات أكتر، وتقارير مستوى أسبوعية.",
    price: egp(studentTier(pricing, "camp").monthly),
    priceNote: `${unit} / شهريًا`,
    popular: true,
    features: [
      `تلخيص حتى ${STUDENT_LIMITS.camp.filesPerMonth} ملف PDF شهريًا (بحد أقصى ${STUDENT_LIMITS.camp.pdfPagesPerFile} صفحة للملف).`,
      `توليد حتى ${STUDENT_LIMITS.camp.quizzesPerMonth} كويز شهريًا من مذكراتك (${STUDENT_LIMITS.camp.questionsPerQuiz} سؤال للكويز).`,
      "كويزات بنك الأسئلة الجاهزة مفتوحة بلا حدود.",
      "جدول المراجعة المتباعد نشط بالكامل + تقارير مستوى أسبوعية.",
      "عدد غير محدود من خطط ما قبل الامتحان.",
    ],
    cta: { label: "ابدأ بمعسكر التفوق", href: "/student/signup" },
  },
  ];
}

export const STUDENT_PLANS: Plan[] = studentPlans();
