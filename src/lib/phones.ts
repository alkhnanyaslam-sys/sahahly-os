/** آخر 9 أرقام من أي رقم هاتف، للمقارنة بين رقم ولي الأمر ورقم حساب البوابة. */
export function tail9(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}
