import type { Metadata } from "next";
import DemoLanding from "@/components/entry/DemoLanding";
import { siteConfig } from "@/config/site";
import { getPlatformSettings } from "@/lib/platform-settings";

/**
 * الرئيسية للزائر = لاندنج الديمو المعتمد، ثابتة مع إعادة توليد دورية
 * عشان تتقدم من كاش Vercel بدل ما تتبني على الخادم في كل زيارة.
 * طلبات أصحاب جلسة الدخول ما بتوصلش هنا أصلًا: الـ middleware بيحوّلها
 * داخليًا لمسار /home-session الديناميكي اللي بيودّي كل دور للوحته
 * (مالك ← /owner، مدرس/مساعد ← /dashboard، طالب ← /student)، فمفيش
 * قراءة كوكيز أو جلسة في الصفحة دي تمنع الكاش.
 */
export const revalidate = 300;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

function buildJsonLd(platformName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: platformName,
    alternateName: siteConfig.nameAr,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    inLanguage: "ar-EG",
    description: siteConfig.description,
    url: siteConfig.url,
  };
}

export default async function HomePage() {
  const settings = await getPlatformSettings();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildJsonLd(settings.platformName)) }}
      />
      <DemoLanding />
    </>
  );
}
