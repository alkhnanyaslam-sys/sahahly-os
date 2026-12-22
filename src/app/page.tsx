import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import HomeLanding from "@/components/HomeLanding";
import { packagesState } from "@/lib/packages";
import { publishedQuestionCount, QUESTION_COUNT_FALLBACK } from "@/lib/question-count";
import { siteConfig } from "@/config/site";

// الصفحة التسويقية مش محتاجة توليد لحظي لكل زائر: ISR كل ٦٠ ثانية بيخلي
// عدد الأسئلة وحالة الباقات محدّثة بحد أقصى دقيقة، والصفحة بتتخدم من
// الكاش على طول بدل استعلامين لقاعدة البيانات في كل طلب.
export const revalidate = 60;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  alternateName: siteConfig.nameAr,
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web",
  inLanguage: "ar-EG",
  description: siteConfig.description,
  url: siteConfig.url,
};

export default async function HomePage() {
  // الباقة المقفولة من إعدادات المالك بتختفي من صفحة الأسعار هنا، على السيرفر،
  // فمفيش فرق بين اللي المالك شايفه واللي الزائر شايفه.
  // الرقم لايف من البنك، وبيتحدّث مع إعادة توليد الصفحة كل ٦٠ ثانية.
  // مهلة قصيرة مع fallback (إصلاح 504): لو قاعدة البيانات بطيئة الصفحة
  // تفتح بالباقات مفتوحة وآخر رقم احتياطي بدل ما تعلّق لحد مهلة المنصة.
  const withFallback = <T,>(promise: Promise<T>, fallback: T): Promise<T> =>
    Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), 2500)),
    ]);
  const [state, questionCount] = await Promise.all([
    withFallback(packagesState(), {}),
    withFallback(publishedQuestionCount(), QUESTION_COUNT_FALLBACK),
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar />
      <HomeLanding disabledPlans={disabled} questionCount={questionCount} />
    </>
  );
}
