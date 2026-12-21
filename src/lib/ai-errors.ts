/**
 * رسالة الخطأ التي يراها المستخدم حين تفشل خدمة الموديل.
 *
 * الأخطاء الراجعة من خدمة الموديل نصوص إنجليزية فيها JSON وكود حالة
 * (مثل `{"code":503,"status":"UNAVAILABLE"}`). هذه النصوص تُسجَّل في اللوج
 * فقط، والمستخدم يقرأ جملة عربية قصيرة تقول له ماذا يفعل.
 *
 * الملف لا يستورد شيئًا من السيرفر، فيصلح للاستخدام في المتصفح أيضًا
 * كخط دفاع ثانٍ أمام أي رد تقني يصل من الشبكة.
 */

export type AiErrorCode = "busy" | "rate" | "timeout" | "model" | "auth" | "unknown";

const MESSAGES: Record<AiErrorCode, string> = {
  busy: "المنصة مشغولة دلوقتي، جرّب تاني بعد دقيقتين.",
  rate: "المنصة مشغولة دلوقتي، جرّب تاني بعد دقيقتين.",
  timeout: "الخدمة واخدة وقت أكتر من المتوقع. جرّب تاني.",
  // عطل عندنا إحنا (موديل اتوقف أو اتغير). الرسالة بتقول «مش من عندك» ومش
  // بتشرح للمستخدم أي موديل ولا أي مزوّد: التفاصيل في اللوج بس.
  model: "مشكلة مؤقتة عندنا، جرّب تاني بعد شوية. المشكلة مش من عندك.",
  auth: "مشكلة مؤقتة عندنا، جرّب تاني بعد شوية. المشكلة مش من عندك.",
  unknown: "حصلت مشكلة، جرّب تاني.",
};

/**
 * المدة اللي جوجل بتقول استنى قدها، من نص الخطأ نفسه.
 *
 * `retryDelay: "57394s"` أو `Please retry in 15h56m34s`. الرقم ده مهم: لما
 * الحصة اليومية تخلص، «جرّب بعد دقيقتين» رسالة كدابة - الطالب هيفضل يجرّب
 * ساعتين وهو مش هينجح. «جرّب بعد ١٦ ساعة» أصدق، وبيوفر عليه المحاولات.
 */
function retryDelayText(raw: string): string | null {
  let seconds = NaN;
  const direct = raw.match(/"retryDelay"\s*:\s*"?(\d+(?:\.\d+)?)s"?/i);
  if (direct) seconds = Number(direct[1]);
  if (!Number.isFinite(seconds)) {
    const human = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
    if (human) {
      seconds = Number(human[1] ?? 0) * 3600 + Number(human[2] ?? 0) * 60 + Number(human[3] ?? 0);
    }
  }
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds <= 90) return "دقيقتين";
  if (seconds < 3600) return `${Math.round(seconds / 60)} دقيقة`;
  const hours = Math.round(seconds / 3600);
  return hours <= 1 ? "ساعة" : `${hours} ساعة`;
}

/** نص الخطأ كما هو: رسالة الخطأ فقط، بلا stack (الـ stack إنجليزي دائمًا). */
function rawText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

/** التصنيف من نص الخطأ الخام، لا من نوعه. */
export function aiErrorCode(error: unknown): AiErrorCode {
  const raw = rawText(error).toLowerCase();
  // الموديل نفسه: جوجل وقفته أو مش موجود في هذا الإصدار من الـ API.
  if (/404|not_found|no longer available|is not supported for generatecontent|model[^\n]{0,40}not found/.test(raw)) {
    return "model";
  }
  // المفتاح: مرفوض أو مش متاح.
  if (/401|403|api_key_invalid|api key not valid|invalid api key|permission_denied|unauthenticated/.test(raw)) {
    return "auth";
  }
  // رد فاضي بلا نص: عطل مؤقت من المزوّد، مش خطأ في الطلب.
  if (/empty_response|رد فاضي/.test(raw)) return "busy";
  if (/429|resource_exhausted|quota|rate limit|too many requests/.test(raw)) return "rate";
  if (/503|unavailable|high demand|overloaded|over capacity|spikes in demand|service unavailable/.test(raw)) {
    return "busy";
  }
  if (/504|deadline_exceeded|deadline|timeout|timed out|etimedout|aborted|abort/.test(raw)) return "timeout";
  return "unknown";
}

/** هل النص جملة عربية كتبناها نحن، أم رسالة تقنية من خدمة خارجية؟ */
function isOurOwnSentence(text: string): boolean {
  if (!/[\u0600-\u06FF]/.test(text)) return false;
  if (/[{}<>[\]"]/.test(text)) return false;
  if (/[A-Za-z]{4,}/.test(text)) return false;
  return text.trim().length > 0 && text.trim().length <= 160;
}

/**
 * الرسالة التي تُعرض للمستخدم. أي نص تقني لا يخرج من هنا أبدًا،
 * ورسالتنا العربية (لو كانت هي سبب الفشل) تخرج كما هي.
 */
export function aiErrorMessage(error: unknown, fallback?: string): string {
  const raw = rawText(error);
  if (isOurOwnSentence(raw)) return raw.trim();
  const code = aiErrorCode(error);
  if (code === "rate" || code === "busy") {
    const wait = retryDelayText(raw);
    if (wait) return `المنصة مشغولة دلوقتي، جرّب تاني بعد ${wait}.`;
  }
  if (code !== "unknown") return MESSAGES[code];
  return fallback ?? MESSAGES.unknown;
}

/** هل النص الذي وصل من الشبكة تقني ويجب ألا يُعرض؟ */
export function looksTechnical(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/[{}]/.test(trimmed)) return true;
  if (/"(code|status|message|error)"\s*:/.test(trimmed)) return true;
  const latin = trimmed.match(/[A-Za-z]/g)?.length ?? 0;
  const arabic = trimmed.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  return latin > arabic;
}

/** نص الشبكة كما يظهر للمستخدم: عربي إن كان عربيًا، وإلا رسالة عامة. */
export function friendlyClientError(text: string | undefined | null, fallback: string): string {
  if (!text || looksTechnical(text)) return fallback;
  return text;
}

/** تسجيل الخطأ الحقيقي في اللوج فقط. */
export function logAiError(scope: string, error: unknown): void {
  const detail =
    error instanceof Error && error.stack ? error.stack : rawText(error);
  console.error(`[ai:${scope}]`, detail.slice(0, 2000));
}
