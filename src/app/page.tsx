import Navbar from "@/components/Navbar";
import HomeLanding from "@/components/HomeLanding";
import { packagesState } from "@/lib/packages";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // الباقة المقفولة من إعدادات المالك بتختفي من صفحة الأسعار هنا، على السيرفر،
  // فمفيش فرق بين اللي المالك شايفه واللي الزائر شايفه.
  const state = await packagesState();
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
      <HomeLanding disabledPlans={disabled} />
    </>
  );
}
