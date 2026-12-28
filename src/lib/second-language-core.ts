/**
 * اللغة الثانية للطالب — منطق نقي بلا قاعدة بيانات.
 *
 * الطالب بيحدد لغته الثانية وهو بيسجل (فرنساوي/ألماني/إيطالي/إسباني/
 * صيني)، وبتتحفظ في ملفه وبتتقفل كالصف والشعبة: تغييرها للمالك فقط.
 * الفلترة في طبقة المواد/التخصيص، مش في بركة اختبار البنك: مواد
 * اللغات الثانية غير لغته ما بتظهرش أصلًا في قائمة مواده وعدّاداتها،
 * والحارس الموحد بيرفض طلبها المباشر بنفس الحكم.
 */

export const SECOND_LANGUAGE_CODES = ["fr", "de", "it", "es", "zh"] as const;

export type SecondLanguageCode = (typeof SECOND_LANGUAGE_CODES)[number];

export const SECOND_LANGUAGES: {
  code: SecondLanguageCode;
  label: string;
  subjectName: string;
}[] = [
  { code: "fr", label: "فرنساوي", subjectName: "اللغة الفرنسية" },
  { code: "de", label: "ألماني", subjectName: "اللغة الألمانية" },
  { code: "it", label: "إيطالي", subjectName: "اللغة الإيطالية" },
  { code: "es", label: "إسباني", subjectName: "اللغة الإسبانية" },
  { code: "zh", label: "صيني", subjectName: "اللغة الصينية" },
];

/** المادة العامة في خريطة المنهج (1ث/2ث وبعض شعب 3ث): مكان اللغة الثانية قبل تسميتها. */
export const GENERIC_SECOND_LANGUAGE_SUBJECT = "اللغة الأجنبية الثانية";

export function isSecondLanguageCode(
  value: unknown
): value is SecondLanguageCode {
  return (
    typeof value === "string" &&
    (SECOND_LANGUAGE_CODES as readonly string[]).includes(value)
  );
}

export function secondLanguageLabel(
  code: string | null | undefined
): string | null {
  return SECOND_LANGUAGES.find((item) => item.code === code)?.label ?? null;
}

export function secondLanguageSubjectName(
  code: string | null | undefined
): string | null {
  return (
    SECOND_LANGUAGES.find((item) => item.code === code)?.subjectName ?? null
  );
}

/** هل الاسم ده مادة لغة ثانية (واحدة من الخمس أو العامة)؟ */
export function isSecondLanguageSubjectName(name: string): boolean {
  const trimmed = name.trim();
  return (
    trimmed === GENERIC_SECOND_LANGUAGE_SUBJECT ||
    SECOND_LANGUAGES.some((item) => item.subjectName === trimmed)
  );
}
