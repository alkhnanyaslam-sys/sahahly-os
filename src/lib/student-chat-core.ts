/**
 * نواة مساعد مذاكرة الطالب — منطق نقي بلا قاعدة بيانات ولا نموذج.
 *
 * القاعدة الحاكمة: الرد ييجي من بنك الأسئلة المتحقق أولًا. الإجابة
 * والشرح المخزّنان يغلبان أي توليد؛ والنموذج (لو موجود) بيبسّط الشرح
 * المسترجع بس، ورده بيترفض لو ما ذكرش الإجابة الصحيحة المخزّنة.
 * لو مفيش نتيجة موثوقة، الرد صريح بعدم التوفر — مفيش اختراع إجابة.
 */

export const CHAT_MAX_MESSAGE = 600;
export const CHAT_MIN_MESSAGE = 3;

/** تنقية مدخلات الطالب: بلا HTML ولا محارف تحكم، ومسافات مضغوطة. */
export function sanitizeChatMessage(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    // محارف تحكم واتجاه خفية ممكن تزوّر عرض النص أو تخفي تعليمات.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_MAX_MESSAGE);
}

/**
 * تطبيع عربي للمطابقة: همزات/ة/ى/تشكيل/تطويل، وأرقام عربية مشرقية
 * لأرقام غربية، عشان «الإجابة» و«الاجابه» و«٣» و«3» يتقابلوا.
 */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set(
  [
    "ما", "ماذا", "كيف", "لماذا", "ليه", "ايه", "إيه", "اشرح", "شرح", "فسر",
    "وضح", "يعني", "هو", "هي", "في", "من", "الى", "إلى", "على", "عن", "ان",
    "أن", "إن", "او", "أو", "ثم", "بعد", "قبل", "عند", "لدى", "بين", "غير",
    "كل", "اي", "أي", "هذا", "هذه", "ذلك", "تلك", "الذي", "التي", "كان",
    "يكون", "تكون", "مع", "لا", "لم", "لن", "قد", "لقد", "بس", "عايز",
    "عاوز", "ممكن", "لو", "سمحت", "من فضلك", "سؤال", "السؤال", "درس",
    "الدرس", "اجابه", "الإجابة", "الاجابه", "صح", "الصح", "صحيحه",
    "the", "what", "how", "why", "explain", "is", "are", "of", "in", "a", "an",
  ].map((w) => normalizeArabic(w))
);

/** كلمات بحث ذات معنى من رسالة الطالب، بلا تكرار وبترتيب الظهور. */
export function chatKeywords(message: string, max = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of normalizeArabic(message).split(" ")) {
    if (token.length < 3) continue;
    if (STOPWORDS.has(token)) continue;
    // «ال» التعريف ما تفرّقش في البحث: «الخلية» و«خلية» واحد.
    const bare = token.startsWith("ال") && token.length > 4 ? token.slice(2) : token;
    if (bare.length < 3 || STOPWORDS.has(bare) || seen.has(bare)) continue;
    seen.add(bare);
    out.push(bare);
    if (out.length >= max) break;
  }
  return out;
}

/** هروب نمط ilike وقيم PostgREST or() — كلمة الطالب مش تعليمات استعلام. */
export function escapeIlikeKeyword(keyword: string): string {
  return keyword.replace(/[\\%_,()*"]/g, " ").replace(/\s+/g, " ").trim();
}

export interface ChatBankRow {
  id: string;
  subject: string | null;
  topic: string | null;
  question: string;
  options: unknown;
  correct_index: number | null;
  model_answer: string | null;
  explanation: string | null;
  source_book: string | null;
  /** أجزاء سؤال مكتوب: [{ answer }] — إجابته في الأجزاء مش model_answer. */
  parts?: unknown;
}

export interface ScoredRow {
  row: ChatBankRow;
  score: number;
  /** نسبة كلمات الطالب اللي ظهرت في السؤال/الموضوع. */
  coverage: number;
  hits: number;
}

/**
 * تسجيل مطابقة صف مسترجع لرسالة الطالب. الموضوع أثقل من نص السؤال،
 * والعبارة الكاملة أثقل من الكلمات المفردة.
 */
export function scoreChatRow(row: ChatBankRow, message: string, keywords: string[]): ScoredRow {
  const questionNorm = normalizeArabic(row.question ?? "");
  const topicNorm = normalizeArabic(row.topic ?? "");
  const messageNorm = normalizeArabic(message);
  let score = 0;
  let hits = 0;
  for (const keyword of keywords) {
    const inQuestion = questionNorm.includes(keyword);
    const inTopic = topicNorm.includes(keyword);
    if (inQuestion || inTopic) hits += 1;
    if (inTopic) score += 3;
    if (inQuestion) score += 2;
  }
  // الطالب لاصق نص السؤال نفسه أو جزء طويل منه: دي أقوى إشارة.
  if (messageNorm.length >= 25 && questionNorm.includes(messageNorm.slice(0, 80))) score += 10;
  if (questionNorm.length >= 25 && messageNorm.includes(questionNorm.slice(0, 80))) score += 10;
  const coverage = keywords.length > 0 ? hits / keywords.length : 0;
  return { row, score, coverage, hits };
}

/**
 * عتبة الثقة: نتيجة واحدة ضعيفة ما تتقدّمش كإجابة موثقة.
 * يا كلمتين مختلفتين على الأقل بتغطية معقولة، يا تطابق عبارة شبه كامل.
 */
export function isReliableMatch(scored: ScoredRow, keywords: string[]): boolean {
  if (scored.score >= 12) return true;
  if (keywords.length === 1) return scored.hits === 1 && scored.score >= 3;
  return scored.hits >= 2 && scored.coverage >= 0.34 && scored.score >= 5;
}

export function stringsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

/** نص الإجابة الصحيحة المخزّنة: الاختيار الصحيح أو الإجابة النموذجية. */
export function storedAnswerText(row: ChatBankRow): string | null {
  const options = stringsOf(row.options);
  if (
    typeof row.correct_index === "number" &&
    row.correct_index >= 0 &&
    row.correct_index < options.length
  ) {
    return options[row.correct_index]!.trim();
  }
  const model = (row.model_answer ?? "").trim();
  if (model) return model;
  if (Array.isArray(row.parts) && row.parts.length > 0) {
    const answers = (row.parts as { answer?: unknown }[])
      .map((part) => (typeof part?.answer === "string" ? part.answer.trim() : ""))
      .filter(Boolean);
    if (answers.length === row.parts.length) return answers.join(" · ");
  }
  return null;
}

/**
 * تركيب الرد من المخزّن فقط — ده الأساس اللي بيظهر دايمًا، وأي تبسيط
 * من نموذج بييجي بعده ومش بيستبدله.
 */
export function composeStoredReply(row: ChatBankRow): string {
  const answer = storedAnswerText(row);
  const explanation = (row.explanation ?? "").trim();
  const lines: string[] = [];
  if (row.topic?.trim()) lines.push(`من درس: ${row.topic.trim()}`);
  lines.push(`السؤال الأقرب في بنك الأسئلة: ${row.question.trim()}`);
  const options = stringsOf(row.options);
  if (options.length >= 2) {
    const marks = ["أ", "ب", "ج", "د", "هـ", "و"];
    lines.push(options.map((opt, i) => `${marks[i] ?? i + 1}) ${opt.trim()}`).join("\n"));
  }
  if (answer) lines.push(`الإجابة الصحيحة الموثقة: ${answer}`);
  if (explanation) lines.push(`الشرح المخزّن: ${explanation}`);
  else if (answer) lines.push("مفيش شرح مخزّن للسؤال ده، فالإجابة الموثقة فوق هي المرجع.");
  return lines.join("\n\n");
}

/** رد صريح لما مفيش نتيجة موثوقة — إرشاد عام بلا إجابة مخترعة. */
export function composeNotFoundReply(subjectNames: string[]): string {
  const subjects = subjectNames.slice(0, 8).join("، ");
  return [
    "مش لاقي في بنك الأسئلة المتحقق إجابة موثوقة لسؤالك، فمش هخترع لك إجابة.",
    "جرّب تكتب اسم الدرس أو نص السؤال زي ما هو، أو اختار المادة من القائمة فوق عشان البحث يضيق.",
    subjects ? `موادك المتاحة هنا: ${subjects}.` : "",
    "وتقدر تتمرّن من «بنك الأسئلة» و«كويز جديد» لحد ما نضيف شرح للدرس ده.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * هل رسالة الطالب بتطابق سؤال في اختبار جارٍ؟ تغطية عالية أو احتواء
 * عبارة — ساعتها الشات ما يكشفش إجابة، يوجّه بس.
 */
export function matchesActiveQuestion(message: string, activeQuestions: string[]): boolean {
  const keywords = chatKeywords(message, 12);
  const messageNorm = normalizeArabic(message);
  for (const active of activeQuestions) {
    const activeNorm = normalizeArabic(active);
    if (!activeNorm) continue;
    if (messageNorm.length >= 25 && activeNorm.includes(messageNorm.slice(0, 80))) return true;
    if (activeNorm.length >= 25 && messageNorm.includes(activeNorm.slice(0, 80))) return true;
    if (keywords.length >= 3) {
      const hits = keywords.filter((k) => activeNorm.includes(k)).length;
      if (hits >= 3 && hits / keywords.length >= 0.6) return true;
    }
  }
  return false;
}

/** طلب صريح لإجابة اختبار جارٍ («إجابة السؤال اللي بحله» ونحوه). */
export function asksActiveExamAnswer(message: string): boolean {
  const norm = normalizeArabic(message);
  return /(اجابه|حل|اختيار).*(الامتحان|الكويز|الاختبار|بحله|بحل|اللي معايا|الحالي)/.test(norm)
    || /(الامتحان|الكويز|الاختبار).*(اجابه|حل)/.test(norm);
}

/**
 * حارس التقييم الجاري — السياسة الموثقة:
 * أثناء أي جلسة جارية (كويز بنك أو جولة أسئلة امتحان) يُحجب الشرح
 * المنهجي كله من الشات (استرجاع البنك والشرح العام معًا)، مش بس
 * الرسالة اللي بتطابق سؤالًا بعينه؛ لأن إعادة الصياغة أو سؤال الدرس
 * نفسه بيكشف الإجابة عمليًا ومطابقة النص وحدها قابلة للالتفاف.
 * أسئلة الحساب (نتائج مسلّمة/أخطاء/اشتراك/مواد) وأفعال التنقل
 * (ابدأ كويز/راجع أخطائي/خطة/ملخص) لا تكشف إجابة، فتفضل شغالة.
 * فشل التحقق من الجلسات = قفل للشرح المنهجي فقط (fail-closed)،
 * والحساب والأفعال ما يتكسروش معاه.
 *
 * نوافذ الجلسة المهجورة (لا حجب للأبد):
 * - جولة الامتحان: بلا مؤقّت في المنتج وحدها 15 سؤالًا، فنافذتها
 *   3 ساعات من الإنشاء؛ بعدها تُعد مهجورة ويرجع الشرح.
 * - الكويز المؤقّت: حدّه الزمني + ساعة سماح فوقه.
 * - الكويز بلا حد زمني: سقف 3 ساعات من البدء بدل الحجب الأبدي.
 */
export const EXAM_ROUND_GUARD_WINDOW_MS = 3 * 60 * 60_000;
export const QUIZ_GUARD_FALLBACK_WINDOW_MS = 3 * 60 * 60_000;
export const QUIZ_GUARD_GRACE_MS = 60 * 60_000;

/** هل جولة امتحان `in_progress` لسه جارية فعليًا ضمن نافذة الحارس؟ */
export function isActiveExamRound(createdAt: string | null, nowMs: number): boolean {
  if (!createdAt) return false;
  const started = new Date(createdAt).getTime();
  if (!Number.isFinite(started)) return false;
  return nowMs - started < EXAM_ROUND_GUARD_WINDOW_MS;
}

/** هل جلسة كويز `in_progress` بدأت ولسه ضمن نافذة الحارس؟ */
export function isActiveQuizSession(
  startedAt: string | null,
  timeLimitMinutes: number | null,
  nowMs: number
): boolean {
  if (!startedAt) return false;
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return false;
  const windowMs =
    typeof timeLimitMinutes === "number" && timeLimitMinutes > 0
      ? timeLimitMinutes * 60_000 + QUIZ_GUARD_GRACE_MS
      : QUIZ_GUARD_FALLBACK_WINDOW_MS;
  return nowMs - started < windowMs;
}

export type ChatGuardState = "active" | "none" | "unknown";
export type ChatGuardDecision = "allow" | "block_active" | "block_unknown";

/**
 * قرار الحارس: الحساب والأفعال مسموحة دايمًا؛ الشرح المنهجي
 * ممنوع أثناء جلسة جارية وممنوع عند تعذر التحقق منها.
 */
export function resolveChatGuard(
  state: ChatGuardState,
  accountOrAction: boolean
): ChatGuardDecision {
  if (accountOrAction) return "allow";
  if (state === "active") return "block_active";
  if (state === "unknown") return "block_unknown";
  return "allow";
}

/** رفض أثناء تقييم جارٍ: بلا إجابة وبلا أي تلميح حل. */
export const ACTIVE_ASSESSMENT_REFUSAL = [
  "إنت بتحل تقييم دلوقتي، فمش هشرح أي درس أو سؤال لحد ما تخلّص — الشرح أثناء الحل يبوّظ قياس مستواك.",
  "كمّل التقييم وسلّمه، وبعد التسليم تعالى وهنشرح أي سؤال وقف معاك بالتفصيل. وأسئلة حسابك ونتائجك المسلّمة أقدر أجاوبها دلوقتي عادي.",
].join("\n\n");

/** رفض الشرح عند تعذر التحقق من الجلسات (fail-closed) بلا تلميح. */
export const CHAT_GUARD_UNAVAILABLE_REFUSAL = [
  "مش قادر أتأكد دلوقتي إن مفيش تقييم جارٍ عندك، فهوقف الشرح المنهجي مؤقتًا عشان ما أكشفش إجابة بالغلط.",
  "جرّب تاني بعد شوية. وأسئلة حسابك ونتائجك المسلّمة أقدر أجاوبها دلوقتي عادي.",
].join("\n\n");

/**
 * برومبت تبسيط مقيد بالمسترجع فقط. النموذج ما يضيفش معلومة من عنده،
 * وما يغيّرش الإجابة، ولو الشرح المخزّن ناقص يقول كده بدل ما يخترع.
 */
export function buildSimplifyPrompt(row: ChatBankRow, studentMessage: string): string {
  const answer = storedAnswerText(row) ?? "";
  const explanation = (row.explanation ?? "").trim();
  return [
    "أنت مساعد مذاكرة لطالب مصري. مهمتك تبسيط الشرح المسترجع من بنك أسئلة موثق فقط.",
    "قواعد صارمة:",
    "- استخدم فقط السؤال والإجابة والشرح المرفقين. ممنوع إضافة معلومة أو مثال أو رقم من عندك.",
    "- الإجابة الصحيحة المرفقة نهائية؛ اذكرها بنصها في أول سطر ولا تناقضها أبدًا.",
    "- لو الشرح المرفق فارغ، اكتب جملة واحدة: الشرح التفصيلي مش متاح في البنك لسه، والإجابة الموثقة هي كذا — بنصها.",
    "- عربي بسيط قريب من الطالب، 120 كلمة كحد أقصى، بلا روابط وبلا تنسيق ماركداون.",
    "",
    `سؤال الطالب: ${studentMessage}`,
    `السؤال من البنك: ${row.question.trim()}`,
    `الإجابة الصحيحة الموثقة: ${answer}`,
    `الشرح المخزّن: ${explanation || "(فارغ)"}`,
  ].join("\n");
}

/**
 * تحقق من رد النموذج قبل عرضه: لازم يذكر الإجابة المخزّنة بنصها
 * (بعد التطبيع) وما يكونش فيه روابط أو طول مبالغ. غير كده بيترفض
 * والطالب يشوف المخزّن بس — النموذج ما يغلبش البنك أبدًا.
 */
export function validateModelReply(reply: string, row: ChatBankRow): string | null {
  const clean = reply
    .replace(/<[^>]*>/g, " ")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 10 || clean.length > 1500) return null;
  const answer = storedAnswerText(row);
  if (!answer) return null;
  const answerNorm = normalizeArabic(answer);
  // إجابة نموذجية طويلة: يكفي ظهور جزء مميز منها؛ اختيار قصير: بنصه.
  const needle = answerNorm.length > 60 ? answerNorm.slice(0, 60) : answerNorm;
  if (needle && !normalizeArabic(clean).includes(needle)) return null;
  return clean;
}

/** كشف مادة مذكورة في الرسالة من قائمة أسماء (مطابقة مطبّعة). */
export function detectSubjectMention(message: string, subjectNames: string[]): string | null {
  const norm = ` ${normalizeArabic(message)} `;
  let best: string | null = null;
  for (const name of subjectNames) {
    const bare = normalizeArabic(name).replace(/^ال/, "");
    if (bare.length < 3) continue;
    if (norm.includes(` ${bare} `) || norm.includes(` ${normalizeArabic(name)} `)) {
      if (!best || bare.length > normalizeArabic(best).length) best = name;
    }
  }
  return best;
}
