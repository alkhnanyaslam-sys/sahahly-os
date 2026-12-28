import { getPlatformSettings } from "@/lib/platform-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * حالة المنصة العامة لصفحات التسجيل والدخول: حقول آمنة بس من
 * إعدادات المنصة (اسم/عملة/صيانة/تسجيل/تجربة). لا أسرار ولا بيانات
 * مستخدمين. القراءة مكاشة خادميًا 30 ثانية وفشلها بيرجع للافتراضي.
 */
export async function GET() {
  const settings = await getPlatformSettings();
  return Response.json(
    {
      platformName: settings.platformName,
      currency: settings.currency,
      maintenanceMode: settings.maintenanceMode,
      registrationEnabled: settings.registrationEnabled,
      trialDays: settings.trialDays,
    },
    { headers: { "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60" } }
  );
}
