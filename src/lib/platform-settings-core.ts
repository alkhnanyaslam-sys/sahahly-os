/**
 * إعدادات المنصة العامة — منطق نقي (بدون قاعدة بيانات) عشان يشتغل على
 * السيرفر والعميل ويتختبر لوحده.
 *
 * القيم الافتراضية هنا هي سلوك المنصة الحالي حرفيًا قبل توصيل الإعدادات:
 * الاسم NAZEMLY OS، العملة جنيه (EGP)، الصيانة مقفولة، التسجيل مفتوح،
 * والتجربة 7 أيام. أي فشل في قراءة قاعدة البيانات بيرجع للقيم دي،
 * فتوصيل الإعدادات عمره ما يغيّر سلوك المنصة لوحده ولا يقفلها.
 *
 * ملحوظة مهمة: أعمدة الأسرار في platform_settings (cron_secret /
 * vapid_*) مش موجودة هنا أصلًا ولا تُقرأ في أي مكان في الميزة دي.
 */

export interface PlatformSettings {
  platformName: string;
  /** كود عملة ISO من 3 حروف، زي EGP. */
  currency: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  registrationEnabled: boolean;
  /** أيام التجربة المجانية للحسابات الجديدة (مدرس وطالب). */
  trialDays: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: "NAZEMLY OS",
  currency: "EGP",
  maintenanceMode: false,
  maintenanceMessage: "المنصة تحت الصيانة مؤقتًا. يرجى المحاولة لاحقًا.",
  registrationEnabled: true,
  trialDays: 7,
};

/** الأعمدة الآمنة الوحيدة اللي بنقراها من platform_settings. */
export const PLATFORM_SETTINGS_COLUMNS =
  "platform_name, currency, maintenance_mode, maintenance_message, registration_enabled, default_trial_days";

export interface PlatformSettingsRow {
  platform_name?: unknown;
  currency?: unknown;
  maintenance_mode?: unknown;
  maintenance_message?: unknown;
  registration_enabled?: unknown;
  default_trial_days?: unknown;
}

const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function isValidCurrency(value: unknown): value is string {
  return typeof value === "string" && CURRENCY_PATTERN.test(value);
}

/**
 * بيحوّل صف قاعدة البيانات لإعدادات صالحة. أي قيمة بايظة أو ناقصة
 * بترجع للافتراضي الحالي بدل ما تكسر الصفحة أو تقفل المنصة بالغلط.
 * الصيانة والتسجيل بيتحسبوا بس لو القيمة boolean صريحة.
 */
export function normalizePlatformSettings(
  row: PlatformSettingsRow | null | undefined
): PlatformSettings {
  if (!row || typeof row !== "object") return { ...DEFAULT_PLATFORM_SETTINGS };

  const name =
    typeof row.platform_name === "string" ? row.platform_name.trim() : "";
  const message =
    typeof row.maintenance_message === "string"
      ? row.maintenance_message.trim()
      : "";
  const trial = row.default_trial_days;

  return {
    platformName:
      name.length >= 2 && name.length <= 60
        ? name
        : DEFAULT_PLATFORM_SETTINGS.platformName,
    currency: isValidCurrency(row.currency)
      ? row.currency
      : DEFAULT_PLATFORM_SETTINGS.currency,
    maintenanceMode: row.maintenance_mode === true,
    maintenanceMessage:
      message.length >= 4 && message.length <= 300
        ? message
        : DEFAULT_PLATFORM_SETTINGS.maintenanceMessage,
    registrationEnabled: row.registration_enabled !== false,
    trialDays:
      typeof trial === "number" &&
      Number.isInteger(trial) &&
      trial >= 0 &&
      trial <= 90
        ? trial
        : DEFAULT_PLATFORM_SETTINGS.trialDays,
  };
}

/** اسم العملة كما يظهر للناس: الجنيه باسمه، وأي عملة تانية بكودها. */
export function currencyLabel(currency: string): string {
  return currency === "EGP" ? "جنيه" : currency;
}

/** مبلغ مع وحدة العملة المضبوطة: «499 جنيه» أو «499 USD». */
export function formatMoney(amount: number, currency: string): string {
  const value = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${value} ${currencyLabel(currency)}`;
}

/** رسالة إغلاق التسجيل الموحّدة للمدرس والطالب. */
export const REGISTRATION_CLOSED_MESSAGE =
  "التسجيل مقفول مؤقتًا دلوقتي. جرّب تاني بعد شوية أو كلّمنا على واتساب.";
