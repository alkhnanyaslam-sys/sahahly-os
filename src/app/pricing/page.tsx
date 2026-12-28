import type { Metadata } from "next";
import DemoHeader from "@/components/entry/DemoHeader";
import PricingPlans from "@/components/entry/PricingPlans";
import PricingCompare from "@/components/entry/PricingCompare";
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
  const visibleTeacherPlans = teacherPlans(settings.currency).filter(
    (plan) => !disabled.includes(`teacher:${plan.id}`)
  );
  const visibleStudentPlans = studentPlans(settings.currency).filter(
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
        <PricingPlans
          id="pricing-teachers"
          eyebrow="باقات المدرسين"
          title="اختر الباقة المناسبة لحجم شغلك"
          subtitle="المجانية للمدرس دائمة بحدود باقة البداية وتتفعّل مرة واحدة عند إنشاء الحساب، وبعدها ما تظهرش تاني كخيار تفعيل. التفعيل المدفوع عبر واتساب."
          plans={visibleTeacherPlans}
          note={teacherPlanNote(settings.currency)}
          tone="teacher"
        />
        <PricingPlans
          id="pricing-students"
          eyebrow="باقات الطلاب"
          title="ذاكر بذكاء وراجع أخطاءك أول بأول"
          subtitle="المجانية للطالب دائمة بحدودها اليومية والشهرية وتتفعّل مرة واحدة عند إنشاء الحساب، وبعدها ما تظهرش تاني كخيار تفعيل."
          plans={visibleStudentPlans}
          note={STUDENT_PLAN_NOTE}
          tone="student"
          muted
          footerLink={{
            label: "عندك سؤال عن باقة الطلاب؟ كلّمنا على واتساب",
            href: whatsappHref("student"),
          }}
        />
        <PricingCompare
          teacherPlans={visibleTeacherPlans}
          studentPlans={visibleStudentPlans}
          currency={settings.currency}
        />
      </main>
    </>
  );
}
