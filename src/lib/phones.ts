import { normalizeEgyptPhone } from "@/lib/utils";

/**
 * مفتاح مقارنة هاتف كامل، لا آخر ٩ أرقام: المطابقة الجزئية كانت
 * بتربط حساب بوابة بسجل طالب تاني بيشاركه آخر ٩ أرقام (أخ أو رقم
 * قريب). الرقم المصري بيتنسّق لصيغة واحدة (20xxxxxxxxxx)، وغيره
 * لازم يكون كاملًا (١٠ أرقام على الأقل) زي ما هو. الأقصر من كده
 * مش رقم يثبت هوية ويرجع null.
 */
export function fullPhoneKey(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const egyptian = normalizeEgyptPhone(raw);
  if (egyptian) return egyptian;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits : null;
}

/** مطابقة رقمين كاملين بعد التنسيق؛ أي رقم ناقص/غير صالح = لا مطابقة. */
export function phonesMatchFull(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const keyA = fullPhoneKey(a);
  const keyB = fullPhoneKey(b);
  return keyA !== null && keyA === keyB;
}
