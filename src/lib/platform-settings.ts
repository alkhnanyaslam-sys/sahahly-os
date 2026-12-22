import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import {
  DEFAULT_PLATFORM_SETTINGS,
  PLATFORM_SETTINGS_COLUMNS,
  normalizePlatformSettings,
  type PlatformSettings,
  type PlatformSettingsRow,
} from "@/lib/platform-settings-core";

export type { PlatformSettings } from "@/lib/platform-settings-core";
export {
  DEFAULT_PLATFORM_SETTINGS,
  REGISTRATION_CLOSED_MESSAGE,
  currencyLabel,
  formatMoney,
} from "@/lib/platform-settings-core";

/**
 * قراءة إعدادات المنصة من platform_settings — أعمدة آمنة صريحة بس،
 * أعمدة الأسرار في الجدول لا تُقرأ هنا أبدًا.
 *
 * الكاش: 30 ثانية مشترك + وسم للإبطال الفوري بعد حفظ المالك.
 * الفشل آمن: مهلة إلغاء قصيرة، وعند خطأ القاعدة بنرجع لسلوك المنصة
 * الحالي (اسم NAZEMLY OS، جنيه، صيانة مقفولة، تسجيل مفتوح، تجربة 7 أيام)
 * بدل ما الصفحات تعلّق أو المنصة تقفل بالغلط وقت تشبع القاعدة.
 */

export const PLATFORM_SETTINGS_TAG = "platform-settings";

/** قراءة حية — لشاشة المالك ومسار الكتابة. بترمي عند خطأ القاعدة. */
export async function platformSettingsFresh(): Promise<PlatformSettings> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("platform_settings")
    .select(PLATFORM_SETTINGS_COLUMNS)
    .eq("id", 1)
    .abortSignal(AbortSignal.timeout(4000))
    .maybeSingle<PlatformSettingsRow>();
  if (error) throw new Error(`platform_settings: ${error.message}`);
  return normalizePlatformSettings(data);
}

const cachedPlatformSettings = unstable_cache(
  platformSettingsFresh,
  ["platform-settings-v1"],
  { revalidate: 30, tags: [PLATFORM_SETTINGS_TAG] }
);

/** الإعدادات السارية: من الكاش، أو الافتراضي الحالي عند أي فشل. */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  try {
    return await cachedPlatformSettings();
  } catch {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}
