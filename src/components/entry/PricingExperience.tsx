"use client";

import { useState } from "react";
import PricingPlans from "@/components/entry/PricingPlans";
import type { Plan } from "@/lib/plans";
import { WHATSAPP_NUMBER } from "@/lib/wa-link";

/**
 * تبويبات أسعار منزلقة (طالب/مدرس) + أسئلة شائعة أكورديون أسفل الباقات
 * (عينة المرحلة 1). الأسعار والمنطق زي ما هم من lib/plans — العرض بس
 * اللي اتغيّر: قسم واحد ظاهر والتبديل بمؤشر منزلق، والقسم التاني
 * موجود في الصفحة مخفي لحد ما يختاره الزائر.
 */
type Audience = "teacher" | "student";

interface SectionProps {
  plans: Plan[];
  note?: string;
  footerLink?: { label: string; href: string };
}

const FAQ: { q: string; a: string }[] = [
  {
    q: "أدفع إزاي؟ فيه بوابة دفع على الموقع؟",
    a: `مفيش بوابة دفع ومفيش سحب تلقائي. التفعيل بيتم على واتساب الدعم والتفعيل ${WHATSAPP_NUMBER.slice(2)}: بتتفق على الباقة الأول، وبعدين تدفع بالطريقة المتفق عليها ويتفعّل حسابك.`,
  },
  {
    q: "الباقة المجانية حدودها إيه؟",
    a: "المجانية دائمة بحدودها وتتفعّل مرة واحدة بس لكل حساب عند إنشائه، وبعدها ما تظهرش تاني كخيار تفعيل. للطالب حدود يومية وشهرية (منها كويزا بنك أسئلة يوميًا)، وللمدرس حدود باقة البداية. مفيش بطاقة ولا مبلغ بيتسحب.",
  },
  {
    q: "معايا برومو كود من مدرسي، الخصم بيتحسب إزاي؟",
    a: "بتكتب الكود عند تفعيل الباقة والدفع (مش عند التسجيل) وبتاخد خصم 20٪ مرة واحدة بس على أول دفعة ليك، على أي باقة تختارها. مفيش خصم على التجديدات أو أي دفعات بعد كده، وبيظهر لك السعر قبل الخصم وقيمة الخصم والمبلغ النهائي قبل ما تدفع.",
  },
  {
    q: "أنا مدرس، عمولة البرومو بتاعتي كام؟",
    a: "ليك برومو كود خاص بيك في إعداداتك الشخصية تشاركه مع طلابك، وبتاخد عمولة 25٪ من المبلغ اللي الطالب دفعه فعلًا بعد الخصم، مرة واحدة بس لكل طالب وفقط لو أول دفعة ليه كانت بكودك. مفيش عمولة على التجديدات، ومش محتاج اشتراك مدفوع عشان يكون ليك كود.",
  },
  {
    q: "ساعات الدعم إمتى؟",
    a: "الدعم متاح كل يوم من 8 صباحًا لـ8 مساءً، ما عدا الجمعة من 6 مساءً لـ8 مساءً (بتوقيت القاهرة)، وبنرد خلال يوم عادة.",
  },
  {
    q: "لو الباقة المدفوعة خلصت، بياناتي بتروح؟",
    a: "لا، حسابك بيرجع لحدود المجانية الدائمة وبياناتك محفوظة، من غير قفل كامل. التجديد بيتفق عليه على واتساب، ومفيش سحب تلقائي.",
  },
];

function PricingFaq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section aria-label="أسئلة شائعة عن الباقات" className="border-t border-line/70">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="eyebrow text-center">أسئلة شائعة</p>
        <h2 className="title mt-3 text-center">قبل ما تختار باقتك</h2>
        <div className="nz-faq mt-8">
          {FAQ.map((item, index) => {
            const isOpen = open === index;
            return (
              <div key={item.q} className={`nz-faq-item${isOpen ? " open" : ""}`}>
                <button
                  type="button"
                  className="nz-faq-q"
                  aria-expanded={isOpen}
                  aria-controls={`pricing-faq-${index}`}
                  onClick={() => setOpen(isOpen ? null : index)}
                >
                  <span>{item.q}</span>
                  <span className="nz-faq-icon" aria-hidden="true">+</span>
                </button>
                <div id={`pricing-faq-${index}`} className="nz-faq-a" aria-hidden={!isOpen}>
                  <div className="nz-faq-a-inner">
                    <p>{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function PricingExperience({
  teacher,
  student,
}: {
  teacher: SectionProps;
  student: SectionProps;
}) {
  const [audience, setAudience] = useState<Audience>("teacher");

  return (
    <>
      <div className="shell pt-8">
        <div
          className="nz-price-tabs"
          role="tablist"
          aria-label="باقات المدرس أو الطالب"
          data-active={audience}
        >
          <span className="nz-price-tabs-thumb" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            aria-selected={audience === "teacher"}
            className={audience === "teacher" ? "on" : ""}
            onClick={() => setAudience("teacher")}
          >
            أنا مدرس / سنتر
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={audience === "student"}
            className={audience === "student" ? "on" : ""}
            onClick={() => setAudience("student")}
          >
            أنا طالب
          </button>
        </div>
      </div>

      <div hidden={audience !== "teacher"}>
        <PricingPlans
          id="pricing-teachers"
          eyebrow="باقات المدرسين"
          title="اختر الباقة المناسبة لحجم شغلك"
          subtitle="المجانية للمدرس دائمة بحدود باقة البداية وتتفعّل مرة واحدة عند إنشاء الحساب، وبعدها ما تظهرش تاني كخيار تفعيل. التفعيل المدفوع عبر واتساب."
          plans={teacher.plans}
          note={teacher.note}
          tone="teacher"
        />
      </div>
      <div hidden={audience !== "student"}>
        <PricingPlans
          id="pricing-students"
          eyebrow="باقات الطلاب"
          title="ذاكر بذكاء وراجع أخطاءك أول بأول"
          subtitle="المجانية للطالب دائمة بحدودها اليومية والشهرية وتتفعّل مرة واحدة عند إنشاء الحساب، وبعدها ما تظهرش تاني كخيار تفعيل."
          plans={student.plans}
          note={student.note}
          tone="student"
          muted
          footerLink={student.footerLink}
        />
      </div>

      <PricingFaq />
    </>
  );
}
