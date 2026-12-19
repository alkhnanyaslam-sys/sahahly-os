/**
 * باقات المدرس وباقات الطالب كما كتبها صاحب المنتج، بنفس الأسعار وبنفس نقاط المميزات.
 * الأسعار نفسها بتتقرا من pricing.ts، والصفحة دي بتضيف الجمهور والمميزات والزرار.
 */

import { STUDENT_TIERS, TEACHER_TIERS, egp } from "@/lib/pricing";
import { PLAN_LIMITS } from "@/lib/plan-limits";

const teacherTier = (id: string) => {
  const tier = TEACHER_TIERS.find((item) => item.id === id);
  if (!tier) throw new Error(`Unknown teacher tier: ${id}`);
  return tier;
};

const studentTier = (id: string) => {
  const tier = STUDENT_TIERS.find((item) => item.id === id);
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

export const TEACHER_PLAN_NOTE =
  "لو احتجت أوراق تصحيح إضافية في أي شهر، تقدر تضيف 500 ورقة بـ 100 جنيه فقط.";

export const STUDENT_PLAN_NOTE =
  "الأسعار شهرية، وبتتفعل من شاشة الاشتراك جوه حساب الطالب أو بالتواصل معانا.";

export const TEACHER_PLANS: Plan[] = [
  {
    id: "starter",
    name: "البداية",
    audience: "للمدرس الفردي والمجموعات الصغيرة",
    pitch: "مناسبة ليك لو بتبدأ تنظم شغلك وتستغنى عن الدفاتر الورقية.",
    price: egp(teacherTier("starter").monthly),
    limits: `${PLAN_LIMITS.starter.maxActiveStudents} طالب نشط · ${PLAN_LIMITS.starter.maxPapersPerMonth} ورقة تصحيح شهريًا`,
    priceNote: "جنيه / شهريًا",
    yearly: `أو ${egp(teacherTier("starter").yearly ?? 0)} جنيه سنويًا — شهرين مجانًا`,
    features: [
      `حتى ${PLAN_LIMITS.starter.maxActiveStudents} طالب نشط.`,
      "تسجيل الحضور والغياب بالكود.",
      "إدارة الاشتراكات وطلبات الدفع والتحويلات.",
      `تصحيح حتى ${PLAN_LIMITS.starter.maxPapersPerMonth} ورقة شهريًا بالنظام.`,
      "مولّد الامتحانات (3 نماذج أ، ب، ج).",
    ],
    cta: { label: "ابدأ الأسبوع المجاني", href: "/signup" },
  },
  {
    id: "pro",
    name: "الاحتراف",
    audience: "للمدرس المشهور",
    pitch: "كل أدوات النظام مفتوحة عشان توفر وقتك ووقت فريقك وتتابع مستوى كل طالب بدقة.",
    price: egp(teacherTier("pro").monthly),
    limits: `${PLAN_LIMITS.pro.maxActiveStudents} طالب نشط · ${PLAN_LIMITS.pro.maxPapersPerMonth?.toLocaleString("en-US")} ورقة تصحيح شهريًا`,
    priceNote: "جنيه / شهريًا",
    yearly: `أو ${egp(teacherTier("pro").yearly ?? 0)} جنيه سنويًا — شهرين مجانًا`,
    popular: true,
    features: [
      `حتى ${PLAN_LIMITS.pro.maxActiveStudents} طالب نشط.`,
      `تصحيح حتى ${PLAN_LIMITS.pro.maxPapersPerMonth?.toLocaleString("en-US")} ورقة شهريًا بالنظام.`,
      "تحليل نقاط الضعف لكل مجموعة ولكل درس.",
      "تقارير شهرية جاهزة للطباعة لكل طالب.",
      "رسائل واتساب جاهزة بضغطة زر للغياب والنتائج.",
      "أولوية في الدعم الفني عبر واتساب.",
    ],
    cta: { label: "ابدأ الأسبوع المجاني", href: "/signup" },
  },
  {
    id: "center",
    name: "السنتر والمؤسسات",
    audience: "للسناتر الكبيرة والمدرسين أصحاب الأعداد الضخمة",
    pitch: "نظام متكامل لإدارة أكتر من مدرس وقاعة، مع سعة استيعابية مفتوحة.",
    price: egp(teacherTier("center").monthly),
    limits: "طلاب بلا حد · سعة تصحيح حسب الاتفاق",
    priceNote: "جنيه / شهريًا",
    yearly: "أو تواصل معنا لتخصيص باقة",
    features: [
      "عدد غير محدود من الطلاب.",
      "إضافة أكتر من مدرس في نفس السنتر، كل مدرس ببياناته المنفصلة.",
      "سعة تصحيح مفتوحة (حسب الاتفاق).",
      "تدريب أونلاين لفريق الاستقبال والمصححين عندك.",
      "ربط مباشر وتصدير واستيراد البيانات من Excel/CSV بلا حدود.",
      "دعم فني مباشر طوال أيام الأسبوع.",
    ],
    cta: { label: "كلّمنا على واتساب", href: "whatsapp-teacher", external: true },
  },
];

export const STUDENT_PLANS: Plan[] = [
  {
    id: "free",
    name: "الباقة المجانية",
    audience: "للتجربة",
    pitch: "ابدأ مجاناً وجرّب بنفسك، ولما تحتاج طاقة أكبر اختار الباقة اللي تناسبك.",
    price: "مجاناً",
    features: [
      "تلخيص ملفين PDF فقط (مرة واحدة عند التسجيل).",
      "توليد 3 كويزات من مذكراتك.",
      "كويزات بنك الأسئلة الجاهزة (بحد أقصى 2 كويز يوميًا).",
      "جدول المراجعة الذكي نشط لآخر 10 أخطاء فقط.",
      "خطة واحدة تجريبية لما قبل الامتحان.",
    ],
    cta: { label: "اعمل حساب مجاني", href: "/student/signup" },
  },
  {
    id: "smart",
    name: "المذاكرة الذكية",
    audience: "الأكثر طلباً",
    pitch: "لمذاكرة منتظمة على مدار الشهر: تلخيص واختبارات ومراجعة متباعدة لكل المواد.",
    price: egp(studentTier("smart").monthly),
    priceNote: "جنيه / شهريًا",
    popular: true,
    features: [
      "تلخيص حتى 8 ملفات PDF شهريًا (بحد أقصى 20 صفحة للملف).",
      "توليد حتى 15 كويز شهريًا من مذكراتك (10 أسئلة للكويز).",
      "كويزات بنك الأسئلة الجاهزة مفتوحة بلا حدود.",
      "جدول المراجعة المتباعد نشط بالكامل لكل المواد.",
      "حتى 3 خطط مذاكرة لما قبل الامتحان في الشهر.",
    ],
    cta: { label: "ابدأ بالمذاكرة الذكية", href: "/student/signup" },
  },
  {
    id: "camp",
    name: "معسكر التفوق",
    audience: "لطلاب الثانوية العامة والمراجعة النهائية",
    pitch: "للمراجعة النهائية قبل الامتحان: ملفات أكبر، كويزات أكتر، وتقارير مستوى أسبوعية.",
    price: egp(studentTier("camp").monthly),
    priceNote: "جنيه / شهريًا",
    features: [
      "تلخيص حتى 20 ملف PDF شهريًا (بحد أقصى 40 صفحة للملف).",
      "توليد حتى 40 كويز شهريًا من مذكراتك (15 سؤال للكويز).",
      "كويزات بنك الأسئلة الجاهزة مفتوحة بلا حدود.",
      "جدول المراجعة المتباعد نشط بالكامل + تقارير مستوى أسبوعية.",
      "عدد غير محدود من خطط ما قبل الامتحان.",
    ],
    cta: { label: "ابدأ بمعسكر التفوق", href: "/student/signup" },
  },
];
