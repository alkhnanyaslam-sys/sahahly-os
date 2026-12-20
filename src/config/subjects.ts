/**
 * قايمة المواد القانونية — مصدر واحد للشاشة وللودر.
 *
 * الشاشة كانت بتحمل قايمة خاصة بيها، واللودر بيحوّل الأسماء الإنجليزية
 * (chemistry, arabic_language) لأسماء عربية. لما الاتنين اختلفوا، «الجغرافيا»
 * اتحوّلت في الشاشة لـ«الدراسات الاجتماعية» وبقت 34 سؤال جاهز مش بتوصل لورقة
 * خالص، والعدد في التقارير كان سليم. فالمصدر بقى واحد.
 *
 * أي مادة جديدة بتتضاف هنا الأول، وبعدها في SUBJECT_ALIASES لو المصدر بيسميها
 * بالإنجليزي.
 */
export const SUBJECTS = [
  "الفيزياء",
  "الكيمياء",
  "الأحياء",
  "الجيولوجيا",
  "اللغة العربية",
  "اللغة الإنجليزية",
  "اللغة الفرنسية",
  "اللغة الألمانية",
  "اللغة الإيطالية",
  "اللغة الإسبانية",
  "اللغة الصينية",
  "رياضيات",
  "الجغرافيا",
  "التاريخ",
  "التربية الدينية الإسلامية",
  "الفلسفة والمنطق",
  "علم النفس والاجتماع",
  "الاقتصاد",
  // قسم مستقل، مش مادة جوه قسم: الأزهر بيتباع ويتصحح لوحده، ومدرس الأزهر
  // مايقابلش أسئلة الثانوي العام والعكس. لسه مفيش صفوف أزهر في البنك،
  // والقسم بيبان فاضي لحد ما أول دفعة توصل.
  "الأزهر",
] as const;

export type Subject = (typeof SUBJECTS)[number];

/**
 * الأسماء الإنجليزية اللي بتيجي في ملفات المصادر → الاسم القانوني.
 * ده نفس الجدول اللي في load_moe2.py؛ لو ضفت مادة، ضيفها في الاتنين.
 */
export const SUBJECT_ALIASES: Record<string, Subject> = {
  physics: "الفيزياء",
  chemistry: "الكيمياء",
  biology: "الأحياء",
  geology: "الجيولوجيا",
  arabic: "اللغة العربية",
  arabic_language: "اللغة العربية",
  arabic_lang: "اللغة العربية",
  english: "اللغة الإنجليزية",
  english_second_language: "اللغة الإنجليزية",
  french: "اللغة الفرنسية",
  french_second_language: "اللغة الفرنسية",
  german_second_language: "اللغة الألمانية",
  italian_second_language: "اللغة الإيطالية",
  spanish_second_language: "اللغة الإسبانية",
  chinese_second_language: "اللغة الصينية",
  math: "رياضيات",
  maths: "رياضيات",
  mathematics: "رياضيات",
  geography: "الجغرافيا",
  history: "التاريخ",
  religion: "التربية الدينية الإسلامية",
  azhar: "الأزهر",
  azhari: "الأزهر",
  azhar_subject: "الأزهر",
  philosophy: "الفلسفة والمنطق",
  psychology_sociology: "علم النفس والاجتماع",
  economics: "الاقتصاد",
};

/** الاسم القانوني لأي مفتاح جاي من ملف مصدر. */
export function canonicalSubject(raw: string): string {
  const key = raw.trim();
  if ((SUBJECTS as readonly string[]).includes(key)) return key;
  return SUBJECT_ALIASES[key.toLowerCase()] ?? key;
}
