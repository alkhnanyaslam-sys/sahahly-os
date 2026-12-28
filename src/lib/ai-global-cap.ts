import { allowRequest } from "@/lib/rate-limit";
import { assertAiGlobalDailyCapWith } from "@/lib/ai-global-cap-policy";

export {
  AiGlobalDailyCapError,
  isAiGlobalDailyCapError,
  parseAiGlobalDailyCap,
} from "@/lib/ai-global-cap-policy";

/**
 * يعدّ نداء ذكاء اصطناعي منطقيًا واحدًا على السقف العالمي اليومي
 * (AI_GLOBAL_DAILY_CAP، افتراضي 20000) ويرمي AiGlobalDailyCapError لو
 * اليوم خلص. التفاصيل والمسارات المغطاة في ai-global-cap-policy.ts.
 *
 * أي مسار بينادي موديل مباشرة (برّه generateContent في gemini.ts) لازم
 * ينادي دي مرة واحدة قبل النداء المنطقي، وإلا إنفاقه برّه السقف.
 */
export async function assertAiGlobalDailyCap(feature: string): Promise<void> {
  await assertAiGlobalDailyCapWith(feature, allowRequest);
}
