/**
 * سياسة سقف إنفاق الذكاء الاصطناعي العالمي اليومي (نقية، بلا قاعدة بيانات).
 *
 * السقف فوق حدود كل مستخدم في المسارات (شات 200/يوم، تصحيح 60/ساعة...).
 * حدود المستخدم الواحد ما تحميش الفاتورة لو حسابات كتير اشتغلت مع بعض أو
 * اتعملت حسابات وهمية؛ السقف ده هو صمام الأمان الأخير على المنصة كلها.
 *
 * AI_GLOBAL_DAILY_CAP: عدد النداءات المنطقية في اليوم (نافذة 24 ساعة
 * متدحرجة بعدّاد bump_rate_limit). غير مضبوط أو قيمة غير صالحة =
 * 20000 (سخي: ~14 نداء/دقيقة على مدار اليوم، أعلى بكتير من استخدام
 * التجربة المحدودة). صفر = تعطيل السقف صراحةً بقرار المالك.
 *
 * العدّ مرة واحدة لكل نداء منطقي، لا لكل محاولة مزوّد/إعادة داخل النداء.
 * المسارات المغطاة (كلها بنفس العدّاد والرسالة):
 * - src/lib/gemini.ts: نقطة الاختناق للشات والتصحيح وتوليد الامتحانات
 *   والكويزات والملخصات (generateContent، وبداخلها failover المزوّدين).
 * - src/lib/contest/ai.ts: تصنيف/جودة/ملخص ملفات المسابقة (جيميني +
 *   failover كنداء منطقي واحد).
 * - src/lib/contest/vision.ts: قراءة PDF بالرؤية، نداء لكل صفحة.
 * - src/lib/exam-verifier.ts: الفحص المستقل، نداء لكل سؤال/دفعة.
 * - src/lib/ingestion/extract.ts وsolve.ts: نداء لكل جزء/حل/تحقق ثانٍ
 *   (العميل المحقون للاختبار ما بيعدّش: مفيش إنفاق فعلي).
 * - src/lib/quiz-verify.ts وquiz-grounding.ts: نداء لكل دفعة فحص.
 *
 * غير مغطى قصدًا: سكربتات scripts/bench اليدوية برّه الإنتاج (مشغّلها
 * بيحط مفتاحه بنفسه؛ اللي منها بينادي دوال src بيعدّ على السقف لو بيئة
 * القاعدة مضبوطة، والعدّاد فاشل-مفتوح من غيرها)، وأي توليد خارجي برّه
 * التطبيق أصلًا. مفيش مسار إنتاجي تاني بينادي موديل: اتفحص
 * models.generateContent وfailoverAcrossProviders في src كلها.
 *
 * العدّاد نفسه فاشل-مفتوح زي باقي حدود المنصة (rate-limit-policy.ts:
 * bucket ‏ai-global-day مسجل fail-open): عطل العدّاد ما يقفلش الشات
 * والتصحيح على الكل، والسقف بيشتغل طول ما القاعدة سليمة وهي الحالة
 * العادية.
 *
 * الملف ده منفصل عن ai-global-cap.ts (اللي بيربط العدّاد الحقيقي) عشان
 * السياسة تتختبر لوحدها من غير قاعدة ولا حزم (scripts/ai-global-cap-selftest.mjs)،
 * وعشان وحدات ingestion اللي بتتحمّل في اختبارات بلا node_modules ما
 * تجرّش عميل Supabase باستيراد ثابت.
 */

export const AI_GLOBAL_DAILY_DEFAULT = 20_000;
export const AI_GLOBAL_CAP_BUCKET = "ai-global-day";
export const AI_GLOBAL_CAP_KEY = "global";
export const AI_GLOBAL_CAP_WINDOW_SECONDS = 86_400;

/** رسالة السقف للمستخدم: aiErrorMessage بتعرضها زي ما هي. */
export const AI_GLOBAL_CAP_MESSAGE =
  "وصلنا لحد الاستخدام اليومي للذكاء الاصطناعي على المنصة. جرّب تاني بكره، وباقي المنصة شغالة عادي.";

/**
 * خطأ بلوغ السقف. نوع مميز عشان المسارات اللي بتبلع أخطاء المزوّد
 * (تصنيف المسابقة بيجرّب مزوّد تاني، إعادة محاولات ingestion) ما تعتبرهوش
 * عطل مزوّد وتكمّل إنفاق من باب تاني.
 */
export class AiGlobalDailyCapError extends Error {
  readonly cap: number;
  readonly feature: string;

  constructor(cap: number, feature: string) {
    super(AI_GLOBAL_CAP_MESSAGE);
    this.name = "AiGlobalDailyCapError";
    this.cap = cap;
    this.feature = feature;
  }
}

export function isAiGlobalDailyCapError(error: unknown): error is AiGlobalDailyCapError {
  return (
    error instanceof AiGlobalDailyCapError ||
    (error instanceof Error && error.name === "AiGlobalDailyCapError")
  );
}

/** تحليل قيمة AI_GLOBAL_DAILY_CAP: فارغ/غير صالح/سالب = الافتراضي، صفر = معطّل. */
export function parseAiGlobalDailyCap(raw: string | undefined | null): number {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return AI_GLOBAL_DAILY_DEFAULT;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return AI_GLOBAL_DAILY_DEFAULT;
  return Math.floor(parsed);
}

export type AiCapAllowRequest = (
  bucket: string,
  key: string,
  windowSeconds: number,
  max: number
) => Promise<boolean>;

/**
 * يعدّ نداءً منطقيًا واحدًا على السقف العالمي ويرمي AiGlobalDailyCapError
 * لو اليوم خلص. السقف صفر (معطّل بقرار المالك) ما بيناديش العدّاد أصلًا.
 */
export async function assertAiGlobalDailyCapWith(
  feature: string,
  allow: AiCapAllowRequest,
  cap: number = parseAiGlobalDailyCap(process.env.AI_GLOBAL_DAILY_CAP)
): Promise<void> {
  if (cap === 0) return;
  const allowed = await allow(
    AI_GLOBAL_CAP_BUCKET,
    AI_GLOBAL_CAP_KEY,
    AI_GLOBAL_CAP_WINDOW_SECONDS,
    cap
  );
  if (!allowed) {
    console.error(`[ai-cap] global daily AI cap reached (${cap}/day), feature=${feature}`);
    throw new AiGlobalDailyCapError(cap, feature);
  }
}
