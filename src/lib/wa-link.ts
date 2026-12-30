/** رابط واتساب جاهز للزائر: رقم المنتج ورسالة تُعرّف المرسل. لا يجمع بيانات ولا يدفع. */
/** مصدر رقم الدعم والتفعيل الواحد — أي شاشة تقرأ من هنا، لا نسخ ثابتة. */
export const WHATSAPP_NUMBER = "201064138526";
export const SUPPORT_PHONE_DISPLAY = `0${WHATSAPP_NUMBER.slice(2)}`;
export const SUPPORT_WHATSAPP_HREF = `https://wa.me/${WHATSAPP_NUMBER}`;

export const WHATSAPP_MESSAGES = {
  teacher: "السلام عليكم، أنا مدرس/صاحب سنتر وعايز أعرف أكتر عن NAZEMLY OS والاشتراك.",
  student: "السلام عليكم، أنا طالب وعايز أعرف أكتر عن اشتراك الطلاب في NAZEMLY OS.",
} as const;

export type WhatsAppVariant = keyof typeof WHATSAPP_MESSAGES;

export function whatsappHref(variant: WhatsAppVariant): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGES[variant])}`;
}

/**
 * رابط تفعيل الاشتراك: الرسالة فيها اسم الحساب ونوعه وحالته والسعر الحالي،
 * فاللي بيرد على واتساب يعرف مين بيكلمه من غير ما يسأل.
 */
export function activationHref(params: {
  kind: "teacher" | "student";
  name: string;
  state: string;
  priceSentence: string;
}): string {
  const typeLabel = params.kind === "teacher" ? "مدرس/سنتر" : "طالب";
  const message = [
    `السلام عليكم، أنا ${params.name} (${typeLabel}) على NAZEMLY OS.`,
    `حالة الحساب: ${params.state}.`,
    params.priceSentence,
    "عايز أفعّل الاشتراك.",
  ].join(" ");
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/**
 * رابط طلب تفعيل مسجل في النظام: الرسالة فيها اسم الحساب وبريده والباقة
 * المطلوبة وسعرها ورقم الطلب، فالمالك يطابق المحادثة مع طلب التفعيل
 * المعلّق في لوحته ويعتمد من هناك. مفيش دفع على الموقع إطلاقًا.
 */
export function activationRequestHref(params: {
  kind: "teacher" | "student";
  name: string;
  email?: string | null;
  planName: string;
  priceLabel: string;
  invoiceNumber: string;
  extraLine?: string;
}): string {
  const typeLabel = params.kind === "teacher" ? "مدرس/سنتر" : "طالب";
  const lines = [
    `السلام عليكم، أنا ${params.name} (${typeLabel}) على NAZEMLY OS.`,
    params.email ? `بريد الحساب: ${params.email}` : null,
    `عايز أفعّل باقة: ${params.planName} (${params.priceLabel}).`,
    params.extraLine ?? null,
    `رقم طلب التفعيل: ${params.invoiceNumber}`,
    "سجلت الطلب على الموقع ومستني تأكيد التفعيل.",
  ].filter(Boolean);
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}

/** رابط تفعيل الباقة الاحترافية وقسم الفيديو — رسالة جاهزة للمالك. */
export function proVideoWhatsAppHref(name?: string | null): string {
  const message = name
    ? `السلام عليكم، أنا ${name} (مدرس) على نظملي. عايز أفعّل الباقة الاحترافية وقسم الفيديو.`
    : "السلام عليكم، أنا مدرس وعايز أفعّل الباقة الاحترافية وقسم الفيديو في نظملي.";
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
