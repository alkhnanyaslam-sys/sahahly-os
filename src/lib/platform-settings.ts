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
 * الأداء: صف واحد بمفتاح أساسي، لكنه كان بيعلّق 4 ثوانٍ وقت تشبع
 * القاعدة بأعمال البنك، وكل صفحة بتستناه في الـlayout. دلوقتي:
 * مهلة 1.2 ثانية، آخر قيمة سليمة معروفة بتتخدم فورًا عند أي فشل
 * (stale-while-error)، وإعادة المحاولة بعد 15 ثانية بس ومن غير ما
 * نرمي خطأ داخل unstable_cache — رمي الخطأ كان بيخلي Next يسجل
 * «revalidating cache» كخطأ Runtime كل مرة ويعيد المحاولة مع كل طلب.
 * الكاش المشترك 5 دقائق بوسم للإبطال الفوري بعد حفظ المالك.
 */

export const PLATFORM_SETTINGS_TAG = "platform-settings";

const SETTINGS_TIMEOUT_MS = 1_200;
const RETRY_AFTER_FAILURE_MS = 15_000;

interface SettingsSnapshot {
  settings: PlatformSettings;
  /** true لو القيمة جاية فعلًا من القاعدة، false لو بديل عند الفشل. */
  ok: boolean;
  at: number;
}

let lastGood: SettingsSnapshot | null = null;
let retryInFlight: Promise<SettingsSnapshot> | null = null;

/** قراءة حية — لشاشة المالك ومسار الكتابة. بترمي عند خطأ القاعدة. */
export async function platformSettingsFresh(
  timeoutMs = 4_000
): Promise<PlatformSettings> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("platform_settings")
    .select(PLATFORM_SETTINGS_COLUMNS)
    .eq("id", 1)
    .abortSignal(AbortSignal.timeout(timeoutMs))
    .maybeSingle<PlatformSettingsRow>();
  if (error) throw new Error(`platform_settings: ${error.message}`);
  const settings = normalizePlatformSettings(data);
  lastGood = { settings, ok: true, at: Date.now() };
  return settings;
}

async function fetchSettingsSnapshot(): Promise<SettingsSnapshot> {
  try {
    const settings = await platformSettingsFresh(SETTINGS_TIMEOUT_MS);
    return { settings, ok: true, at: Date.now() };
  } catch {
    // لا نرمي: البديل آخر قيمة سليمة أو الافتراضي الحالي، والكاش
    // بيحتفظ بيه مع علامة فشل عشان نعيد المحاولة بعد مهلة قصيرة.
    return {
      settings: lastGood?.settings ?? { ...DEFAULT_PLATFORM_SETTINGS },
      ok: false,
      at: Date.now(),
    };
  }
}

const cachedPlatformSettings = unstable_cache(
  fetchSettingsSnapshot,
  ["platform-settings-v2"],
  { revalidate: 300, tags: [PLATFORM_SETTINGS_TAG] }
);

/** الإعدادات السارية: من الكاش، أو آخر قيمة سليمة عند أي فشل. */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  let snapshot: SettingsSnapshot;
  try {
    snapshot = await cachedPlatformSettings();
  } catch {
    snapshot = {
      settings: lastGood?.settings ?? { ...DEFAULT_PLATFORM_SETTINGS },
      ok: false,
      at: 0,
    };
  }
  if (snapshot.ok) {
    if (!lastGood || snapshot.at >= lastGood.at) lastGood = snapshot;
    return snapshot.settings;
  }
  // قيمة بديلة قديمة: لو عندنا أحدث منها في الذاكرة نخدمها، ولو عدى
  // وقت إعادة المحاولة نحاول مرة واحدة مجمعة لكل الطلبات المتزامنة.
  if (lastGood && lastGood.at > snapshot.at) return lastGood.settings;
  if (Date.now() - snapshot.at < RETRY_AFTER_FAILURE_MS) {
    return snapshot.settings;
  }
  retryInFlight ??= fetchSettingsSnapshot().finally(() => {
    retryInFlight = null;
  });
  const retried = await retryInFlight;
  return retried.settings;
}
