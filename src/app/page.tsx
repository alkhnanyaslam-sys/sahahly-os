import Navbar from "@/components/Navbar";
import HomeLanding from "@/components/HomeLanding";
import { packagesState } from "@/lib/packages";
import { publishedQuestionCount } from "@/lib/question-count";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // الباقة المقفولة من إعدادات المالك بتختفي من صفحة الأسعار هنا، على السيرفر،
  // فمفيش فرق بين اللي المالك شايفه واللي الزائر شايفه.
  const state = await packagesState();
  // رقم لايف من البنك، بكاش ٦٠ ثانية جوه publishedQuestionCount.
  const questionCount = await publishedQuestionCount();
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
      <Navbar />
      <HomeLanding disabledPlans={disabled} questionCount={questionCount} />
    </>
  );
}
