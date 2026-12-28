import { SUBJECTS, SUBJECT_ALIASES, canonicalSubject } from "@/config/subjects";
import { contentLanguageOf } from "@/lib/question-language-core";
import { normalizeArabic } from "@/lib/student-chat-core";

/**
 * قفل مادة المدرس — نواة نقية قابلة للاختبار.
 *
 * القاعدة: المدرس يشتغل على مادته المختارة بس (teachers.subject) في كل
 * قسم. أي طلب صريح بمادة تانية (باراميتر/حقل subject أو لغة محتوى غير
 * لغة مادته) بيترفض 403، وأي إنشاء/بحث/توليد عنوانه أو نصه بيذكر مادة
 * تانية صراحة بيترفض برضه. البيانات التاريخية المشروعة (تقييمات
 * ومجموعات وتسليمات قديمة بلا بُعد مادة أصلًا، مقيدة بـ teacher_id)
 * ما بتتفلترش ولا بتتكسر: الحارس على الطلب الجديد، مش على الماضي.
 *
 * مادة المدرس نص حر تاريخيًا («فيزياء» من غير «ال»، أو English key، أو
 * اسم خارج القايمة القانونية)، فالمقارنة بتتم بمفتاح قانوني مطبّع،
 * والاسم غير المعروف مفتاحه صورته المطبّعة نفسها عشان المساواة تفضل
 * شغالة من غير ما نخترع له مادة قانونية.
 */

/** أسماء بديلة شائعة في كلام المدرسين/التسجيل → الاسم القانوني. */
const EXTRA_ALIASES: Record<string, string> = {
  "فيزياء": "الفيزياء",
  "كيمياء": "الكيمياء",
  "أحياء": "الأحياء",
  "احياء": "الأحياء",
  "جيولوجيا": "الجيولوجيا",
  "عربي": "اللغة العربية",
  "العربي": "اللغة العربية",
  "عربية": "اللغة العربية",
  "العربية": "اللغة العربية",
  "إنجليزي": "اللغة الإنجليزية",
  "انجليزي": "اللغة الإنجليزية",
  "إنجليزية": "اللغة الإنجليزية",
  "الإنجليزية": "اللغة الإنجليزية",
  "انجليزية": "اللغة الإنجليزية",
  "فرنساوي": "اللغة الفرنسية",
  "فرنسي": "اللغة الفرنسية",
  "فرنسية": "اللغة الفرنسية",
  "الفرنسية": "اللغة الفرنسية",
  "ألماني": "اللغة الألمانية",
  "الماني": "اللغة الألمانية",
  "ألمانية": "اللغة الألمانية",
  "الألمانية": "اللغة الألمانية",
  "إيطالي": "اللغة الإيطالية",
  "ايطالي": "اللغة الإيطالية",
  "إيطالية": "اللغة الإيطالية",
  "الإيطالية": "اللغة الإيطالية",
  "إسباني": "اللغة الإسبانية",
  "اسباني": "اللغة الإسبانية",
  "إسبانية": "اللغة الإسبانية",
  "الإسبانية": "اللغة الإسبانية",
  "صيني": "اللغة الصينية",
  "صينية": "اللغة الصينية",
  "الصينية": "اللغة الصينية",
  "رياضيات": "الرياضيات",
  "رياضيات تطبيقية": "الرياضيات التطبيقية",
  "استاتيكا": "الرياضيات التطبيقية",
  "جغرافيا": "الجغرافيا",
  "تاريخ": "التاريخ",
  "فلسفة": "الفلسفة والمنطق",
  "منطق": "الفلسفة والمنطق",
  "فلسفة ومنطق": "الفلسفة والمنطق",
  "علم النفس": "علم النفس والاجتماع",
  "علم الاجتماع": "علم النفس والاجتماع",
  "نفس واجتماع": "علم النفس والاجتماع",
  "اقتصاد": "الاقتصاد",
  "تربية دينية": "التربية الدينية الإسلامية",
  "دينية إسلامية": "التربية الدينية الإسلامية",
  "أزهر": "الأزهر",
  "الازهر": "الأزهر",
  german: "اللغة الألمانية",
  italian: "اللغة الإيطالية",
  spanish: "اللغة الإسبانية",
  chinese: "اللغة الصينية",
  french: "اللغة الفرنسية",
  "applied mathematics": "الرياضيات التطبيقية",
  applied_math: "الرياضيات التطبيقية",
};

/**
 * مواد بتتذكر في النصوص بس مش في القايمة القانونية للبنك: ذكرها الصريح
 * في عنوان/بحث/شات مدرس مادته غيرها يبقى طلب مادة تانية. مدرسها نفسه
 * (teachers.subject بنفس الاسم) مفتاحه بيقابلها عادي.
 */
const MENTION_ONLY_SUBJECTS = ["الدراسات الاجتماعية"] as const;

function stripDefinite(token: string): string {
  return token.startsWith("ال") && token.length > 3 ? token.slice(2) : token;
}

/** صورة مطبّعة للمقارنة: تطبيع عربي + شيل «ال» من أول كل كلمة. */
export function subjectKeyOf(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const canonical = canonicalSubject(text);
  const known =
    (SUBJECTS as readonly string[]).includes(canonical) ||
    (MENTION_ONLY_SUBJECTS as readonly string[]).includes(canonical)
      ? canonical
      : EXTRA_ALIASES[text] ?? EXTRA_ALIASES[text.toLowerCase()] ?? null;
  const base = known ?? canonical;
  return normalizeArabic(base).split(" ").map(stripDefinite).join(" ");
}

/** الاسم القانوني لمادة المدرس لو معروفة، وإلا النص المسجل نفسه. */
export function teacherSubjectLabel(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const canonical = canonicalSubject(text);
  if ((SUBJECTS as readonly string[]).includes(canonical)) return canonical;
  return EXTRA_ALIASES[text] ?? EXTRA_ALIASES[text.toLowerCase()] ?? text;
}

export interface SubjectRequest {
  subject?: string | null;
  language?: string | null;
}

const LANGUAGE_NAMES: Record<string, string> = {
  ar: "ar",
  arabic: "ar",
  "عربي": "ar",
  "العربية": "ar",
  en: "en",
  english: "en",
  "إنجليزي": "en",
  "الإنجليزية": "en",
  fr: "fr",
  french: "fr",
  "فرنساوي": "fr",
  "الفرنسية": "fr",
  de: "de",
  german: "de",
  "ألماني": "de",
  "الألمانية": "de",
  it: "it",
  italian: "it",
  "إيطالي": "it",
  "الإيطالية": "it",
  es: "es",
  spanish: "es",
  "إسباني": "es",
  "الإسبانية": "es",
  zh: "zh",
  chinese: "zh",
  "صيني": "zh",
  "الصينية": "zh",
};

/**
 * طلب صريح بمادة/لغة غير مادة المدرس → رسالة الرفض، وإلا null.
 * بلا مادة مطلوبة = مفيش طلب، وبيانات المدرس التاريخية بتعدي زي ما هي.
 * مدرس لسه ما اختارش مادة وطلب مادة صراحة = رفض (نفس سلوك دروس البنك):
 * مفيش مادة مختارة يشتغل عليها، فأي مادة مطلوبة تبقى غير مؤكدة.
 */
export function subjectRequestViolation(
  teacherSubject: string | null | undefined,
  request: SubjectRequest
): string | null {
  const ownLabel = teacherSubjectLabel(teacherSubject);
  const requested = typeof request.subject === "string" ? request.subject.trim() : "";
  if (requested) {
    const ownKey = subjectKeyOf(teacherSubject);
    if (!ownKey) {
      return "لسه ما اخترتش مادتك في حسابك، فمش هنقدر نشتغل على مادة مطلوبة. كمّل بيانات مادتك الأول.";
    }
    if (subjectKeyOf(requested) !== ownKey) {
      return `المادة المطلوبة مش مادتك. حسابك مسجل على ${ownLabel} بس، والقسم ده بيشتغل على مادتك فقط.`;
    }
  }
  const language = typeof request.language === "string" ? request.language.trim() : "";
  if (language && ownLabel) {
    const requestedCode = LANGUAGE_NAMES[language] ?? LANGUAGE_NAMES[language.toLowerCase()] ?? null;
    // لغة محتوى غير لغة المادة = خلط لغات، حتى لو المادة نفسها صح.
    if (requestedCode && requestedCode !== contentLanguageOf(ownLabel)) {
      return `لغة المحتوى المطلوبة مش لغة مادتك (${ownLabel}). القسم ده بيشتغل بلغة مادتك فقط.`;
    }
  }
  return null;
}

/** استخراج المادة/اللغة المطلوبة صراحة من باراميترات أو جسم طلب. */
export function requestedSubjectOf(
  source: URLSearchParams | Record<string, unknown> | null | undefined
): SubjectRequest {
  if (!source) return {};
  const read = (key: string): string | null => {
    const value =
      source instanceof URLSearchParams ? source.get(key) : source[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    subject: read("subject") ?? read("subject_name") ?? read("subjectName"),
    language: read("language") ?? read("content_language") ?? read("contentLanguage"),
  };
}

/**
 * كلمات ملتبسة: «تاريخ» يعني ميعاد، و«أحياء» يعني مناطق، و«اقتصاد»
 * و«منطق» و«اجتماع» كلام عام. دول ما يتحسبوش ذكر مادة إلا في سياق
 * مادة واضح جنبهم، أو لو النص كله هو الكلمة (بحث/عنوان بمادة واحدة).
 */
const WEAK_ALIASES = new Set([
  "تاريخ", "احياء", "اقتصاد", "منطق", "اجتماع", "فلسفه",
  // صفات لغات بتتقال في كلام عام («اكتب عربي»)، مش طلب مادة لوحدها.
  "عربي", "انجليزي", "فرنساوي", "فرنسي", "الماني", "ايطالي", "اسباني", "صيني",
]);
const SUBJECT_CONTEXT = new Set(
  [
    "مادة", "كويز", "واجب", "امتحان", "اختبار", "درس", "شرح", "اشرح",
    "أسئلة", "اسئلة", "سؤال", "مجموعة", "حصة", "منهج", "مراجعة",
    "تدريس", "مدرس", "أستاذ", "استاذ", "تقييم", "ورقة", "باب", "فصل",
  ].map((word) => normalizeArabic(word))
);

interface AliasPhrase {
  label: string;
  tokens: string[];
  weak: boolean;
  /** مواد اللغات: «بالعربي» لغة كلام مش طلب مادة، فحرف الباء ما يتفكش. */
  languageSubject: boolean;
}

function aliasPhrases(): AliasPhrase[] {
  const byPhrase = new Map<string, AliasPhrase>();
  const add = (phrase: string, label: string) => {
    const tokens = normalizeArabic(phrase).split(" ").filter(Boolean);
    if (tokens.length === 0) return;
    const key = tokens.join(" ");
    if (byPhrase.has(key)) return;
    byPhrase.set(key, {
      label,
      tokens,
      weak: tokens.length === 1 && WEAK_ALIASES.has(stripDefinite(tokens[0]!)),
      languageSubject: label.startsWith("اللغة "),
    });
  };
  for (const subject of SUBJECTS) add(subject, subject);
  for (const subject of MENTION_ONLY_SUBJECTS) add(subject, subject);
  for (const [alias, label] of Object.entries(SUBJECT_ALIASES)) add(alias, label);
  for (const [alias, label] of Object.entries(EXTRA_ALIASES)) add(alias, label);
  // الأطول الأول: «الرياضيات التطبيقية» قبل «الرياضيات»، فمدرس التطبيقية
  // ما يتحسبش ذاكر رياضيات عامة والعكس.
  return [...byPhrase.values()].sort(
    (a, b) => b.tokens.length - a.tokens.length || b.tokens.join(" ").length - a.tokens.join(" ").length
  );
}

const ALIASES = aliasPhrases();

function tokenMatches(textToken: string, aliasToken: string, languageSubject: boolean): boolean {
  const candidates = new Set([textToken]);
  // سوابق عربية ملزوقة: والكيمياء، للكيمياء، فالكيمياء، بالكيمياء.
  // الباء والكاف ما يتفكوش لمواد اللغات عشان «بالعربي/بالإنجليزي»
  // تفضل لغة كلام مش طلب مادة.
  let token = textToken;
  if (/^[وف]/.test(token) && token.length > 3) {
    token = token.slice(1);
    candidates.add(token);
  }
  if (/^[لبك]/.test(token) && token.length > 3 && !(languageSubject && /^[بك]/.test(token))) {
    candidates.add(token.slice(1));
  }
  const aliasBare = stripDefinite(aliasToken);
  for (const candidate of candidates) {
    if (candidate === aliasToken || stripDefinite(candidate) === aliasBare) return true;
  }
  return false;
}

/** المواد المذكورة صراحة في نص حر، بأسمائها القانونية وبلا تكرار. */
export function mentionedSubjects(text: string | null | undefined): string[] {
  const raw = (text ?? "").trim();
  if (!raw) return [];
  const tokens = normalizeArabic(raw).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const consumed = new Array<boolean>(tokens.length).fill(false);
  const found: string[] = [];

  for (const alias of ALIASES) {
    const width = alias.tokens.length;
    for (let start = 0; start + width <= tokens.length; start += 1) {
      if (consumed.slice(start, start + width).some(Boolean)) continue;
      const matches = alias.tokens.every((aliasToken, offset) =>
        tokenMatches(tokens[start + offset]!, aliasToken, alias.languageSubject)
      );
      if (!matches) continue;
      if (alias.weak) {
        const wholeText = tokens.length === width;
        const nearby = tokens
          .slice(Math.max(0, start - 3), Math.min(tokens.length, start + width + 3))
          .some((token) => SUBJECT_CONTEXT.has(stripDefinite(token)) || SUBJECT_CONTEXT.has(token));
        if (!wholeText && !nearby) continue;
      }
      for (let offset = 0; offset < width; offset += 1) consumed[start + offset] = true;
      if (!found.includes(alias.label)) found.push(alias.label);
    }
  }
  return found;
}

/**
 * أول مادة تانية مذكورة صراحة في نص إنشاء/بحث/توليد، وإلا null.
 * مدرس بلا مادة مختارة: ما نقدرش نحكم على نص حر، فمفيش حظر هنا
 * (الحظر الصريح في subjectRequestViolation لطلب المادة المباشر).
 */
export function otherSubjectMention(
  teacherSubject: string | null | undefined,
  text: string | null | undefined
): string | null {
  const ownKey = subjectKeyOf(teacherSubject);
  if (!ownKey) return null;
  for (const mentioned of mentionedSubjects(text)) {
    if (subjectKeyOf(mentioned) !== ownKey) return mentioned;
  }
  return null;
}

/** رسالة رفض ذكر مادة تانية في نص، أو null لو النص نضيف. */
export function subjectTextViolation(
  teacherSubject: string | null | undefined,
  text: string | null | undefined,
  action: string
): string | null {
  const other = otherSubjectMention(teacherSubject, text);
  if (!other) return null;
  const ownLabel = teacherSubjectLabel(teacherSubject);
  return `ده ${action} بمادة تانية غير مادتك. حسابك مسجل على ${ownLabel} بس، فمش هينفع نكمل بمادة غيرها.`;
}
