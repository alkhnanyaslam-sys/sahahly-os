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
