import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import HomeLanding from "@/components/HomeLanding";
import { packagesState } from "@/lib/packages";
import { publishedQuestionCount } from "@/lib/question-count";
import { siteConfig } from "@/config/site";
import { getPlatformSettings } from "@/lib/platform-settings";

// الصفحة التسويقية مش محتاجة توليد لحظي لكل زائر: ISR كل ٦٠ ثانية بيخلي
// عدد الأسئلة وحالة الباقات محدّثة بحد أقصى دقيقة، والصفحة بتتخدم من
// الكاش على طول بدل استعلامين لقاعدة البيانات في كل طلب.
export const revalidate = 60;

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
  // الباقة المقفولة من إعدادات المالك بتختفي من صفحة الأسعار هنا، على السيرفر،
  // فمفيش فرق بين اللي المالك شايفه واللي الزائر شايفه.
  // الرقم لايف من البنك، وبيتحدّث مع إعادة توليد الصفحة كل ٦٠ ثانية.
  // مهلة قصوى: توليد الصفحة (بيلد/ISR) ما يعلّقش على استعلام بطيء —
  // بعد ٨ ثواني بنكمل بالافتراضي والرقم الاحتياطي.
  const withTimeout = <T,>(p: Promise<T>, fallback: T): Promise<T> =>
    Promise.race([
      p.catch(() => fallback),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), 5000)),
    ]);
  const [state, questionCount, settings] = await Promise.all([
    withTimeout(packagesState(), {}),
    withTimeout(publishedQuestionCount(), 120318),
    getPlatformSettings(),
  ]);
  const disabled = [
    ...(Object.entries(state?.teacher ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `teacher:${id}`) as string[]),
    ...(Object.entries(state?.student ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `student:${id}`) as string[]),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildJsonLd(settings.platformName)) }}
      />
      <Navbar />
      <HomeLanding disabledPlans={disabled} questionCount={questionCount} currency={settings.currency} trialDays={settings.trialDays} />
    </>
  );
}
