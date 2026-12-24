import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { getPlatformSettings } from "@/lib/platform-settings";
import BrandMark from "@/components/BrandMark";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPlatformSettings();
  return {
    title: `صيانة مؤقتة | ${settings.platformName}`,
    robots: { index: false, follow: false },
  };
}

/**
 * صفحة وضع الصيانة: الـ middleware بيحوّل الزوار والطلاب والمدرسين
 * هنا لما المالك يفعّل الصيانة من الإعدادات، وصاحب جلسة بوابة
 * الإدارة بيعدي عشان يقدر يقفلها.
 */
export default async function MaintenancePage() {
  const settings = await getPlatformSettings();
  return (
    <main className="entry-hero mx-auto flex min-h-[70vh] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-panel bg-navy" aria-hidden="true">
        <BrandMark className="h-8 w-8" />
      </span>
      <span className="badge badge-warning mt-4">
        <Wrench size={14} aria-hidden="true" /> صيانة مؤقتة
      </span>
      <h1 className="mt-5 text-2xl font-extrabold text-ink">
        {settings.platformName} تحت الصيانة
      </h1>
      <p className="mt-3 leading-8 text-ink-soft">{settings.maintenanceMessage}</p>
      <p className="mt-2 text-sm text-ink-muted">
        بياناتك وحسابك زي ما هما. جرّب تاني بعد شوية.
      </p>
    </main>
  );
}
