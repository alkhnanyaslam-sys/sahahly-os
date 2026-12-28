import type { Metadata } from "next";
import { publicMetadata } from "@/lib/seo";
import DemoHeader from "@/components/entry/DemoHeader";
import PricingExperience from "@/components/entry/PricingExperience";
import PricingCompare from "@/components/entry/PricingCompare";
import { packagesState } from "@/lib/packages";
import { getPlatformSettings } from "@/lib/platform-settings";
import { studentPlans, teacherPlans, teacherPlanNote, studentPlanNote } from "@/lib/plans";
import { whatsappHref } from "@/lib/wa-link";
import { livePricing } from "@/lib/live-pricing";

/**
 * صفحة الأسعار المستقلة بشكل الديمو (هيدر/فوتر الديمو) — الأسعار
 * مش قسم لاندنج على الرئيسية. الباقات المقفولة من إعدادات المالك
 * بتختفي هنا على السيرفر زي ما بتترفض في الفعل نفسه.
 */
export const revalidate = 60;

export const metadata: Metadata = publicMetadata({
  title: "الأسعار",
  description: "باقات الطالب والمدرس والسنتر في نظملي، والتفعيل عبر واتساب من غير بوابة دفع.",
  path: "/pricing",
});

export default async function PricingPage() {
  const [state, settings] = await Promise.all([
    Promise.race([
      packagesState(),
      new Promise<Awaited<ReturnType<typeof packagesState>>>((resolve) =>
        setTimeout(() => resolve({}), 5000)
      ),
    ]),
    getPlatformSettings(),
  ]);
  const pricing = await livePricing();
  const disabled = [
    ...Object.entries(state?.teacher ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `teacher:${id}`),
    ...Object.entries(state?.student ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `student:${id}`),
  ];
  const visibleTeacherPlans = teacherPlans(settings.currency, pricing).filter(
    (plan) => !disabled.includes(`teacher:${plan.id}`)
  );
  const visibleStudentPlans = studentPlans(settings.currency, pricing).filter(
    (plan) => !disabled.includes(`student:${plan.id}`)
  );

  return (
    <>
      <DemoHeader skipHref="/#choose" />
      <main className="entry-hero">
        <div className="shell pt-10 sm:pt-14">
          <p className="eyebrow">الأسعار</p>
          <h1 className="title mt-3">باقة على قد رحلتك وفصلك</h1>
          <p className="mt-3 max-w-2xl text-body text-ink-soft">
            الباقة المجانية دائمة بحدودها وتتفعّل مرة واحدة لكل حساب، والتفعيل المدفوع دايمًا عبر واتساب — مفيش بوابة دفع
            ومفيش سحب تلقائي.
          </p>
        </div>
        <PricingExperience
          teacher={{
            plans: visibleTeacherPlans,
            note: teacherPlanNote(settings.currency, pricing),
          }}
          student={{
            plans: visibleStudentPlans,
            note: studentPlanNote(pricing),
            footerLink: {
              label: "عندك سؤال عن باقة الطلاب؟ كلّمنا على واتساب",
              href: whatsappHref("student"),
            },
          }}
        />
        <PricingCompare
          teacherPlans={visibleTeacherPlans}
          studentPlans={visibleStudentPlans}
          currency={settings.currency}
          term={{ ...pricing.term, price: pricing.foundingOffer.active && pricing.term.launch ? pricing.term.launch : pricing.term.price }}
        />
      </main>
    </>
  );
}
