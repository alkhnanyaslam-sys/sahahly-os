import type { Metadata } from "next";
import DemoHeader from "@/components/entry/DemoHeader";
import PricingPlans from "@/components/entry/PricingPlans";
import { packagesState } from "@/lib/packages";
import { getPlatformSettings } from "@/lib/platform-settings";
import { studentPlans, teacherPlans, teacherPlanNote, STUDENT_PLAN_NOTE } from "@/lib/plans";
import { whatsappHref } from "@/lib/wa-link";

/**
 * صفحة الأسعار المستقلة بشكل الديمو (هيدر/فوتر الديمو) — الأسعار
 * مش قسم لاندنج على الرئيسية. الباقات المقفولة من إعدادات المالك
 * بتختفي هنا على السيرفر زي ما بتترفض في الفعل نفسه.
 */
export const revalidate = 60;

export const metadata: Metadata = {
  title: "الأسعار",
  description: "باقات الطالب والمدرس والسنتر في نظملي، والتفعيل عبر واتساب من غير بوابة دفع.",
  alternates: { canonical: "/pricing" },
};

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
  const disabled = [
    ...Object.entries(state?.teacher ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `teacher:${id}`),
    ...Object.entries(state?.student ?? {})
      .filter(([, enabled]) => enabled === false)
      .map(([id]) => `student:${id}`),
  ];

  return (
    <>
      <DemoHeader skipHref="/#choose" />
      <main className="entry-hero">
        <div className="shell pt-10 sm:pt-14">
          <p className="eyebrow">الأسعار</p>
          <h1 className="title mt-3">باقة على قد رحلتك وفصلك</h1>
          <p className="mt-3 max-w-2xl text-body text-ink-soft">
            ابدأ مجانًا أو بتجربة كاملة، والتفعيل دايمًا عبر واتساب — مفيش بوابة دفع
            ومفيش سحب تلقائي.
          </p>
        </div>
        <PricingPlans
          id="pricing-teachers"
          eyebrow="باقات المدرسين"
          title="اختر الباقة المناسبة لحجم شغلك"
          subtitle={`ابدأ بـ ${settings.trialDays} أيام مجانية بالكامل بدون بطاقة بنكية، وبعدها اختار النظام اللي يناسبك. التفعيل عبر واتساب.`}
          plans={teacherPlans(settings.currency).filter(
            (plan) => !disabled.includes(`teacher:${plan.id}`)
          )}
          note={teacherPlanNote(settings.currency)}
          tone="teacher"
        />
        <PricingPlans
          id="pricing-students"
          eyebrow="باقات الطلاب"
          title="ذاكر بذكاء وراجع أخطاءك أول بأول"
          subtitle="ابدأ مجاناً وجرّب بنفسك، ولما تحتاج طاقة أكبر لمذاكرتك ومذكراتك اختار الباقة اللي تناسبك."
          plans={studentPlans(settings.currency).filter(
            (plan) => !disabled.includes(`student:${plan.id}`)
          )}
          note={STUDENT_PLAN_NOTE}
          tone="student"
          muted
          footerLink={{
            label: "عندك سؤال عن باقة الطلاب؟ كلّمنا على واتساب",
            href: whatsappHref("student"),
          }}
        />
      </main>
    </>
  );
}
