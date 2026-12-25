/**
 * لغة أسئلة مادة لطالب بعينه — القاعدة الواحدة لكل مسارات التوليد
 * (وزارة، بنك، كويز، جولة امتحان). وحدة نقية بلا أي اعتماد، عشان
 * اختبارات البنش تثبت عدم الخلط من غير قاعدة بيانات.
 *
 * مادة اللغة نفسها بتتقرا بلغة اللغة اللي بتدرّسها (فرنسي كمادة = فرنسي)،
 * وأي مادة تانية بتتقرا بلغة دراسة الطالب المحفوظة في ملفه من أول ما
 * سجّل — مش اختيار عابر في الشاشة. من غير القاعدة دي مسار الوزارة كان
 * بيسحب صفوف المادة بكل طبعاتها (عربي وفرنسي وإنجليزي) ويخلطهم في
 * امتحان واحد لطالب اختار عربي (بلاغ إسلام 25 ديسمبر 2026).
 */
export function contentLanguageOf(subjectName: string): string {
  const name = subjectName.replace(/\s+/g, " ").trim();
  const map: [string, string][] = [
    ["الإنجليزية", "en"],
    ["الفرنسية", "fr"],
    ["الألمانية", "de"],
    ["الإيطالية", "it"],
    ["الإسبانية", "es"],
    ["الصينية", "zh"],
    ["اليابانية", "ja"],
  ];
  for (const [needle, code] of map) {
    if (name.includes(needle)) return code;
  }
  return "ar";
}

export function questionLanguageFor(
  subjectName: string,
  studyLanguage: string | null | undefined
): string {
  const subjectLanguage = contentLanguageOf(subjectName);
  if (subjectLanguage !== "ar") return subjectLanguage;
  const study = (studyLanguage ?? "ar").trim().toLowerCase();
  return ["ar", "en", "fr", "de"].includes(study) ? study : "ar";
}

/**
 * هل صف سؤال ينفع للغة المطلوبة؟ الصف بلا لغة مسجّلة بيعدّي (نفس حكم
 * العدّادات والبنك من زمان)، وأي لغة مسجّلة مختلفة بتتشال — فالمحاولة
 * الواحدة عمرها ما تخلط لغتين مسجّلتين.
 */
export function rowMatchesQuestionLanguage(
  rowLanguage: string | null | undefined,
  wanted: string
): boolean {
  return !rowLanguage || rowLanguage === wanted;
}

/** شرط PostgREST لنفس القاعدة، للاستعلام نفسه قبل ما الصفوف توصل. */
export function questionLanguageOrFilter(wanted: string): string {
  return `language.is.null,language.eq.${wanted}`;
}
