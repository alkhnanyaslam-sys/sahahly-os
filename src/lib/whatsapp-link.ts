/**
 * روابط واتساب بالضغط فقط: مفيش API ولا مفتاح ولا إرسال في الخلفية.
 * الرابط بيفتح واتساب على رسالة مكتوبة، والمدرس هو اللي يبعتها بنفسه.
 */

/** يحوّل أي كتابة لرقم مصري/دولي إلى صيغة wa.me (بدون +)، أو null لو مش رقم صالح. */
/** أرقام عربية مشرقية/فارسية (٠١٢٣ / ۰۱۲۳) إلى أرقام لاتينية. */
export function toLatinDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = toLatinDigits(raw).replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);

  // مصري محلي: 010/011/012/015 + 8 أرقام (11 رقم) — 013 وأخواتها مش موبايل مصري.
  if (/^01[0125]\d{8}$/.test(digits)) return `20${digits.slice(1)}`;
  // مصري بدون الصفر: 10/11/12/15 + 8 أرقام
  if (/^1[0125]\d{8}$/.test(digits)) return `20${digits}`;
  // دولي مصري: 20 + موبايل مصري فقط (الأرضي 02 مش واتساب)
  if (/^201[0125]\d{8}$/.test(digits)) return digits;
  if (digits.startsWith("20") || digits.startsWith("0")) return null;
  // دولي عام بكود دولة: 9-15 رقم ولا يبدأ بصفر (القصير من غير كود دولة يترفض)
  if (/^[1-9]\d{8,14}$/.test(digits)) return digits;
  return null;
}

/**
 * قالب المدرس المخصص: يستبدل {student} وأخواتها بقيم الطالب.
 * قالب فاضي/مش موجود = النص الافتراضي. متغير مجهول يفضل زي ما هو
 * عشان المدرس يشوفه في المعاينة ويصلحه، مش يختفي بصمت.
 */
export function renderTemplate(
  template: string | null | undefined,
  vars: Record<string, string | number>,
  fallback: string
): string {
  const text = template?.trim();
  if (!text) return fallback;
  return clean(
    text.replace(/\{(\w+)\}/g, (whole, key: string) =>
      key in vars ? String(vars[key]) : whole
    )
  );
}

/** رابط wa.me مع نص مُرمَّز. لو الرقم مش صالح يرجع null. */
export function whatsappUrl(raw: string | null | undefined, message: string): string | null {
  const number = normalizeWhatsAppNumber(raw);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** غياب: اسم الطالب والتاريخ والسؤال عن السبب. */
export function attendanceDraft(input: {
  studentName: string;
  dateLabel: string;
}): string {
  return clean(
    `${input.studentName} كان غايب النهاردة ${input.dateLabel}. حابب أعرف السبب، ولو فيه عذر ابعتهولي وأنا أسجله.`
  );
}

/** دفع: نفس أرقام وكلمات صفحة الطالب، عشان الرسالة والصفحة ما يختلفوش. */
export function paymentDraft(input: {
  studentName: string;
  monthLabel: string;
  amountLabel: string;
  transferNumber: string;
  wallet: string;
  studentCode: string;
}): string {
  const walletPart = input.wallet ? ` (${input.wallet})` : "";
  const codePart = input.studentCode ? ` واكتب في ملاحظة التحويل كود الطالب ${input.studentCode}.` : ".";
  const amountPart = `${input.studentName} لشهر ${input.monthLabel}: ${input.amountLabel}`;

  if (!input.transferNumber.trim()) {
    return clean(
      `اشتراك ${amountPart}. ابعتلي صورة التحويل بعد ما تحوّل وأنا أأكد الاستلام.`
    );
  }

  return clean(
    `اشتراك ${amountPart}. حوّل على ${input.transferNumber}${walletPart}${codePart} وبعد التحويل ارفع صورة التحويل من صفحته وأنا أأكد الاستلام.`
  );
}

/** رسالة الطالب للمدرس: مين هو، والشهر والمبلغ والكود. */
export function studentDraft(input: {
  studentName: string;
  studentCode: string;
  monthLabel: string;
  amountLabel: string;
}): string {
  const codePart = input.studentCode ? ` كود ${input.studentCode}` : "";
  return clean(
    `أنا ${input.studentName}${codePart}. بخصوص اشتراك شهر ${input.monthLabel} بمبلغ ${input.amountLabel}. عايز أتأكد من التحويل معاك.`
  );
}

/** نتيجة ورق: اسم الطالب والامتحان والدرجة، واسم المدرس اللي باعت. */
export function gradeDraft(input: {
  studentName: string;
  assessmentTitle: string;
  scoreLabel: string;
  totalLabel: string;
  teacherName?: string | null;
}): string {
  const from = input.teacherName ? ` التصحيح اتراجع واعتمد من ${input.teacherName}.` : "";
  return clean(
    `نتيجة ${input.studentName} في ${input.assessmentTitle}: ${input.scoreLabel} من ${input.totalLabel}.${from} تقدر تشوف الدرجة على بوابة التسليم بكود الطالب.`
  );
}

/** رسالة عامة من جدول الطلاب: اسم الطالب وطلب وقت للكلام. */
export function generalDraft(input: { studentName: string }): string {
  return clean(`مساء الخير، بخصوص ${input.studentName}، عايز أتكلم معاك في أمر يخصه. إمتى يناسبك؟`);
}
