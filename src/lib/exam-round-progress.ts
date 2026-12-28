/**
 * حفظ تقدّم جولة الامتحان على جهاز الطالب نفسه (localStorage).
 *
 * نفس فكرة حفظ الكويز (`quiz-answers-${id}` في صفحة الكويز): الإجابات بتتكتب
 * محليًا مع كل اختيار، وبتتقرأ عند إعادة الفتح، وبتتمسح بعد التسليم الناجح.
 * الفرق هنا إن الجولة مالهاش صفحة بمعرّف في الرابط: الجولة بتتولد من زر
 * «ابدأ» وبتعيش في حالة المكوّن، فإعادة تحميل الصفحة كانت بتضيّع الجولة
 * نفسها (معرّفها وأسئلتها) مش الإجابات بس. عشان كده المحفوظ هنا هو الجولة
 * العامة زي ما وصلت من السيرفر + إجابات الطالب + موضعه + وقت البداية.
 *
 * ضوابط الأمان:
 * - المحفوظ أسئلة «عامة» بس: id/format/question/options. أي حقل تاني
 *   (correct_index/explanation/model_answer/...) بيترمي في التنقية قبل
 *   الحفظ وقبل الاسترجاع، فمفيش إجابة صحيحة بتتخزن على الجهاز أبدًا،
 *   حتى لو السيرفر بعتها بالغلط يومًا ما.
 * - المفتاح مربوط بالمستخدم والجولة معًا: مؤشر نشط لكل مستخدم، وبيانات
 *   لكل (مستخدم، جولة). طالب تاني على نفس الجهاز مايشوفش تقدّم غيره،
 *   والسيرفر أصلًا بيرفض تسليم جولة مش بتاعة صاحب الجلسة.
 * - الاسترجاع مابيخلقش جولة جديدة ومابيعدّيش حد اليوم: الجولة اتحسبت
 *   على الحد لحظة إنشائها في السيرفر، والاسترجاع بيكمّل نفس الجولة.
 * - صلاحية الحفظ ٧ أيام من آخر تعديل: استرجاع جلسة حل، مش أرشيف.
 *   بعدها بيتمسح، زي ما إعادة التحميل كانت بتضيّعه قبل الميزة دي.
 * - أي بيانات تالفة/معدّلة يدويًا بتتنقّى أو بتترفض كلها؛ الإجابة لازم
 *   تشاور على سؤال موجود وخيار موجود فعلًا.
 */

export interface ExamRoundPublicQuestion {
  id: number;
  format: string;
  question: string;
  options: string[];
  /** أشكال السؤال بروابط موقّعة وقت بدء الجولة (٢٥٪ صور بقدر التوفر). */
  figures?: { url: string }[];
}

export interface ExamRoundProgress {
  v: 1;
  roundId: string;
  subject: string;
  questions: ExamRoundPublicQuestion[];
  answers: Record<string, number>;
  /** وقت بداية الجولة على الجهاز (ms). مفيش مؤقّت خادمي للجولة، فده للعرض/الصلاحية بس. */
  startedAt: number;
  updatedAt: number;
  /** موضع التمرير وقت آخر حفظ، عشان الرجوع لنفس المكان في القائمة الطويلة. */
  scrollY: number;
  /** آخر سؤال اتجاوب/اتلمس (ترتيبه في القائمة، بيبدأ من صفر). */
  lastIndex: number;
}

/** الحد الأدنى من واجهة Storage، عشان المنطق يتختبر بره المتصفح. */
export interface ProgressStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const EXAM_ROUND_PROGRESS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const MAX_QUESTIONS = 30;
const MAX_OPTIONS = 10;
const MAX_QUESTION_CHARS = 10_000;
const MAX_OPTION_CHARS = 2_000;
const ROUND_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/;

export function examRoundActiveKey(userId: string): string {
  return `nazemly-exam-round-active-v1:${userId}`;
}

export function examRoundProgressKey(userId: string, roundId: string): string {
  return `nazemly-exam-round-progress-v1:${userId}:${roundId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * تنقية الأسئلة العامة: الحقول الأربعة المسموحة بس، وأي حقل إجابة/شرح
 * بيترمي. بترجع null لو الشكل مش سليم كله — جولة ناقصة أسوأ من لا جولة.
 */
export function sanitizeExamRoundQuestions(raw: unknown): ExamRoundPublicQuestion[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_QUESTIONS) return null;
  const seen = new Set<number>();
  const questions: ExamRoundPublicQuestion[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    const { id, format, question, options } = item;
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || seen.has(id)) return null;
    if (typeof question !== "string" || question.trim().length === 0 || question.length > MAX_QUESTION_CHARS) {
      return null;
    }
    if (!Array.isArray(options) || options.length < 2 || options.length > MAX_OPTIONS) return null;
    if (!options.every((option) => typeof option === "string" && option.length <= MAX_OPTION_CHARS)) {
      return null;
    }
    seen.add(id);
    // الأشكال: روابط https بس وبعدد محدود؛ أي حاجة تانية بتتشال من
    // السؤال بدل ما تفسد استرجاع الجولة كلها.
    const figures = Array.isArray(item.figures)
      ? (item.figures as unknown[])
          .filter(
            (figure): figure is { url: string } =>
              isRecord(figure) &&
              typeof figure.url === "string" &&
              figure.url.startsWith("https://") &&
              figure.url.length <= 2000
          )
          .slice(0, 4)
          .map((figure) => ({ url: figure.url }))
      : [];
    questions.push({
      id,
      format: typeof format === "string" && format.length <= 30 ? format : "mcq",
      question,
      options: options as string[],
      ...(figures.length > 0 ? { figures } : {}),
    });
  }
  return questions;
}

/** إجابات الطالب بس: مفتاحها سؤال موجود، وقيمتها خيار موجود في السؤال ده. */
export function sanitizeExamRoundAnswers(
  raw: unknown,
  questions: ExamRoundPublicQuestion[]
): Record<string, number> {
  const answers: Record<string, number> = {};
  if (!isRecord(raw)) return answers;
  const byId = new Map(questions.map((question) => [String(question.id), question]));
  for (const [key, value] of Object.entries(raw)) {
    const question = byId.get(key);
    if (!question) continue;
    if (typeof value !== "number" || !Number.isInteger(value)) continue;
    if (value < 0 || value >= question.options.length) continue;
    answers[key] = value;
  }
  return answers;
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * قراءة المحفوظ وتنقيته. `now` بتتعدى من بره عشان الاختبار يتحكم في الوقت.
 * أي خلل (شكل، صلاحية، جولة مختلفة عن المؤشر) = null، والمستدعي يمسح.
 */
export function parseExamRoundProgress(
  rawJson: string | null,
  expectedRoundId: string,
  now: number
): ExamRoundProgress | null {
  if (!rawJson) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.v !== 1) return null;
  if (typeof raw.roundId !== "string" || raw.roundId !== expectedRoundId) return null;
  if (!ROUND_ID_PATTERN.test(raw.roundId)) return null;
  if (typeof raw.subject !== "string" || raw.subject.length > 100) return null;

  const questions = sanitizeExamRoundQuestions(raw.questions);
  if (!questions) return null;

  const startedAt = finiteNonNegative(raw.startedAt);
  const updatedAt = finiteNonNegative(raw.updatedAt);
  if (startedAt === null || updatedAt === null) return null;
  // ساعة جهاز متقدمة شوية مقبولة، بس بداية في المستقبل البعيد بيانات معدّلة.
  if (startedAt > now + 5 * 60 * 1000 || updatedAt > now + 5 * 60 * 1000) return null;
  if (now - updatedAt > EXAM_ROUND_PROGRESS_MAX_AGE_MS) return null;

  const scrollY = finiteNonNegative(raw.scrollY) ?? 0;
  const lastIndexRaw = finiteNonNegative(raw.lastIndex) ?? 0;
  const lastIndex = Math.min(Math.floor(lastIndexRaw), questions.length - 1);

  return {
    v: 1,
    roundId: raw.roundId,
    subject: raw.subject,
    questions,
    answers: sanitizeExamRoundAnswers(raw.answers, questions),
    startedAt,
    updatedAt,
    scrollY: Math.floor(scrollY),
    lastIndex,
  };
}

/**
 * بناء نسخة الحفظ من حالة المكوّن. الأسئلة والإجابات بيتنقّوا هنا كمان،
 * فاللي بيوصل localStorage مستحيل يحمل إجابة صحيحة مهما كان مصدره.
 * بترجع null لو الجولة نفسها مش صالحة للحفظ.
 */
export function buildExamRoundProgress(input: {
  roundId: string;
  subject: string;
  questions: unknown;
  answers: unknown;
  startedAt: number;
  scrollY: number;
  lastIndex: number;
  now: number;
}): ExamRoundProgress | null {
  if (!ROUND_ID_PATTERN.test(input.roundId)) return null;
  const questions = sanitizeExamRoundQuestions(input.questions);
  if (!questions) return null;
  return {
    v: 1,
    roundId: input.roundId,
    subject: input.subject.slice(0, 100),
    questions,
    answers: sanitizeExamRoundAnswers(input.answers, questions),
    startedAt: input.startedAt,
    updatedAt: input.now,
    scrollY: Math.max(0, Math.floor(input.scrollY) || 0),
    lastIndex: Math.min(Math.max(0, Math.floor(input.lastIndex) || 0), questions.length - 1),
  };
}

/** حفظ + تحديث المؤشر النشط. فشل التخزين (وضع خاص/مساحة) بيتدفن: الحل بيكمل من غير حفظ. */
export function saveExamRoundProgress(
  storage: ProgressStorage,
  userId: string,
  progress: ExamRoundProgress
): void {
  try {
    storage.setItem(examRoundProgressKey(userId, progress.roundId), JSON.stringify(progress));
    storage.setItem(examRoundActiveKey(userId), progress.roundId);
  } catch {
    // التخزين المحلي غير متاح؛ الجولة شغالة في الذاكرة زي قبل الميزة.
  }
}

/**
 * استرجاع الجولة النشطة للمستخدم ده. المحفوظ التالف/المنتهي بيتمسح
 * (مؤشر + بيانات) عشان مايعلّقش الطالب في جولة مش هتتسلّم.
 */
export function loadExamRoundProgress(
  storage: ProgressStorage,
  userId: string,
  now: number
): ExamRoundProgress | null {
  let roundId: string | null = null;
  try {
    roundId = storage.getItem(examRoundActiveKey(userId));
  } catch {
    return null;
  }
  if (!roundId || !ROUND_ID_PATTERN.test(roundId)) {
    if (roundId) clearExamRoundProgress(storage, userId);
    return null;
  }
  let rawJson: string | null = null;
  try {
    rawJson = storage.getItem(examRoundProgressKey(userId, roundId));
  } catch {
    return null;
  }
  const progress = parseExamRoundProgress(rawJson, roundId, now);
  if (!progress) {
    clearExamRoundProgress(storage, userId, roundId);
    return null;
  }
  return progress;
}

/** مسح المؤشر والبيانات. بعد التسليم، أو لما السيرفر يقول الجولة خلصت/مش موجودة. */
export function clearExamRoundProgress(
  storage: ProgressStorage,
  userId: string,
  roundId?: string
): void {
  try {
    const active = roundId ?? storage.getItem(examRoundActiveKey(userId));
    if (active) storage.removeItem(examRoundProgressKey(userId, active));
    storage.removeItem(examRoundActiveKey(userId));
  } catch {
    // لا شيء.
  }
}
