/** رابط واتساب جاهز للزائر: رقم المنتج ورسالة تُعرّف المرسل. لا يجمع بيانات ولا يدفع. */
export const WHATSAPP_NUMBER = "201016295024";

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
}): string {
  const typeLabel = params.kind === "teacher" ? "مدرس/سنتر" : "طالب";
  const lines = [
    `السلام عليكم، أنا ${params.name} (${typeLabel}) على NAZEMLY OS.`,
    params.email ? `بريد الحساب: ${params.email}` : null,
    `عايز أفعّل باقة: ${params.planName} (${params.priceLabel}).`,
    `رقم طلب التفعيل: ${params.invoiceNumber}`,
    "سجلت الطلب على الموقع ومستني تأكيد التفعيل.",
  ].filter(Boolean);
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}
