/** ثوابت وأنواع مشتركة بين صفحات بنك الأسئلة في مركز المالك وواجهاتها. */

export const ANSWER_STATUSES = [
  "official",
  "derived",
  "published_third_party",
  "held",
  "missing",
] as const;
export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

/** الحالات القابلة للخدمة فعليًا (نفس PRINTABLE_ANSWER_STATUSES في student-track). */
export const PUBLISHABLE_STATUSES = ["official", "derived", "published_third_party"] as const;

export const ANSWER_STATUS_LABELS: Record<string, string> = {
  official: "رسمية",
  derived: "مستنتجة/محسوبة",
  published_third_party: "منشورة (طرف ثالث)",
  held: "محجوزة للمراجعة",
  missing: "بدون إجابة موثوقة",
};

export const QUESTION_FORMATS = ["mcq", "true_false", "essay", "fill_blank"] as const;
export const FORMAT_LABELS: Record<string, string> = {
  mcq: "اختيار من متعدد",
  true_false: "صح / خطأ",
  essay: "مقالي",
  fill_blank: "إكمال فراغ",
};

export const LANGUAGES = ["ar", "en", "fr", "de", "it", "es", "zh", "ja"] as const;
export const LANGUAGE_LABELS: Record<string, string> = {
  ar: "العربية",
  en: "الإنجليزية",
  fr: "الفرنسية",
  de: "الألمانية",
  it: "الإيطالية",
  es: "الإسبانية",
  zh: "الصينية",
  ja: "اليابانية",
};

export const LICENSE_STATUSES = ["unknown", "ministry_official", "licensed", "internal"] as const;
export const LICENSE_LABELS: Record<string, string> = {
  unknown: "غير موثّق",
  ministry_official: "وزاري رسمي",
  licensed: "مرخّص موثّق",
  internal: "أصلي داخلي",
  unlicensed: "بلا حق خدمة",
  open_licensed: "ترخيص مفتوح موثّق",
  public_domain: "ملك عام موثّق",
};

/** مشكلات الجودة القابلة للفلترة في قائمة الأسئلة. */
export const QUESTION_ISSUES = [
  "no_explanation",
  "no_topic",
  "missing_figure",
  "duplicate_options",
  "no_correct_index",
] as const;
export type QuestionIssue = (typeof QUESTION_ISSUES)[number];
export const ISSUE_LABELS: Record<string, string> = {
  no_explanation: "بلا شرح",
  no_topic: "غير مصنّف (موضوع فارغ)",
  missing_figure: "يحتاج صورة وبلا صورة مرفقة",
  duplicate_options: "اختيارات مكررة",
  no_correct_index: "بلا فهرس إجابة صحيحة",
};

export interface QuestionFilters {
  q: string;
  subject: string;
  topic: string;
  format: string;
  language: string;
  sourceBook: string;
  answerStatus: string;
  needsFigure: string; // "" | "1" | "0"
  issue: string;
  holdReason: string;
  sort: string; // newest | oldest | subject | updated
}

export function parseQuestionFilters(
  params: Record<string, string | string[] | undefined> | URLSearchParams
): QuestionFilters {
  const get = (key: string): string => {
    const value =
      params instanceof URLSearchParams ? params.get(key) ?? "" : params[key];
    return (Array.isArray(value) ? value[0] ?? "" : value ?? "").trim();
  };
  const answerStatus = get("answer_status");
  const format = get("format");
  const language = get("language");
  const issue = get("issue");
  const needsFigure = get("needs_figure");
  const sort = get("sort");
  return {
    q: get("q").slice(0, 120),
    subject: get("subject").slice(0, 120),
    topic: get("topic").slice(0, 160),
    format: (QUESTION_FORMATS as readonly string[]).includes(format) ? format : "",
    language: (LANGUAGES as readonly string[]).includes(language) ? language : "",
    sourceBook: get("source_book").slice(0, 200),
    answerStatus: (ANSWER_STATUSES as readonly string[]).includes(answerStatus)
      ? answerStatus
      : "",
    needsFigure: needsFigure === "1" || needsFigure === "0" ? needsFigure : "",
    issue: (QUESTION_ISSUES as readonly string[]).includes(issue) ? issue : "",
    holdReason: get("hold_reason").slice(0, 300),
    sort: ["newest", "oldest", "subject", "updated"].includes(sort) ? sort : "newest",
  };
}

export function filtersToSearchParams(filters: QuestionFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.subject) params.set("subject", filters.subject);
  if (filters.topic) params.set("topic", filters.topic);
  if (filters.format) params.set("format", filters.format);
  if (filters.language) params.set("language", filters.language);
  if (filters.sourceBook) params.set("source_book", filters.sourceBook);
  if (filters.answerStatus) params.set("answer_status", filters.answerStatus);
  if (filters.needsFigure) params.set("needs_figure", filters.needsFigure);
  if (filters.issue) params.set("issue", filters.issue);
  if (filters.holdReason) params.set("hold_reason", filters.holdReason);
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  return params;
}

/** هل الفلاتر كلها على أعمدة مفهرسة؟ عندها العدّ الدقيق آمن. */
export function filtersAreIndexed(filters: QuestionFilters): boolean {
  return (
    !filters.q &&
    !filters.topic &&
    !filters.format &&
    !filters.language &&
    !filters.needsFigure &&
    !filters.issue &&
    !filters.holdReason
  );
}

export interface QuestionInput {
  subject: string;
  topic: string;
  level: string;
  stage: string;
  format: string;
  language: string;
  question: string;
  options: string[];
  correctIndex: number | null;
  modelAnswer: string;
  explanation: string;
  sourceBook: string;
  answerStatus: string;
  holdReason: string;
}

/** تحقق بنيوي كامل قبل أي حفظ. يرجع قائمة أخطاء عربية (فارغة = سليم). */
export function validateQuestionInput(input: QuestionInput): string[] {
  const errors: string[] = [];
  if (!input.subject.trim()) errors.push("المادة مطلوبة.");
  if (!input.topic.trim()) errors.push("الموضوع/الفصل مطلوب للتصنيف.");
  if (input.question.trim().length < 5) errors.push("نص السؤال قصير جدًا أو فارغ.");
  if (!(QUESTION_FORMATS as readonly string[]).includes(input.format))
    errors.push("نوع السؤال غير معروف.");
  if (!(LANGUAGES as readonly string[]).includes(input.language))
    errors.push("اللغة غير معروفة.");
  if (!(ANSWER_STATUSES as readonly string[]).includes(input.answerStatus))
    errors.push("حالة الإجابة غير معروفة.");
  if (input.answerStatus === "held" && !input.holdReason.trim())
    errors.push("الحجز (held) يشترط سببًا مكتوبًا.");

  const options = input.options.map((option) => option.trim());
  if (input.format === "mcq") {
    if (options.length !== 4 || options.some((option) => !option))
      errors.push("سؤال الاختيار من متعدد يحتاج 4 اختيارات غير فارغة.");
    if (new Set(options).size !== options.length)
      errors.push("فيه اختيارات مكررة نصًا.");
    if (
      input.correctIndex === null ||
      input.correctIndex < 0 ||
      input.correctIndex >= options.length
    )
      errors.push("لازم تحديد الاختيار الصحيح.");
  }
  if (input.format === "true_false") {
    if (options.length !== 2 || options.some((option) => !option))
      errors.push("سؤال صح/خطأ يحتاج اختيارين.");
    if (input.correctIndex === null || input.correctIndex < 0 || input.correctIndex > 1)
      errors.push("لازم تحديد الإجابة الصحيحة (صح أم خطأ).");
  }
  const publishable = (PUBLISHABLE_STATUSES as readonly string[]).includes(input.answerStatus);
  if (publishable && !input.explanation.trim())
    errors.push("السؤال المنشور يحتاج شرحًا للإجابة.");
  if (publishable && input.format !== "mcq" && input.format !== "true_false" && !input.modelAnswer.trim())
    errors.push("السؤال المنشور يحتاج إجابة نموذجية.");
  return errors;
}

export function optionsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item : String(item ?? "")));
}
