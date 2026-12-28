import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { billingPlans, currentSubscription, paymentDetails, subjectInvoices } from "@/lib/billing-server";
import { activationHref } from "@/lib/wa-link";
import { livePriceSentence } from "@/lib/live-pricing";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import BillingClient from "@/components/billing/BillingClient";
import { ScratchReveal } from "@/components/magic/Magic";
import { PricingQuick } from "@/components/student/DemoBodies";

export const metadata: Metadata = { title: "اشتراكي والتفعيل" };
export const dynamic = "force-dynamic";

export default async function StudentBillingPage() {
  const student = await requireStudent();
  const [planContext, plansResult, subscription, invoices, details] = await Promise.all([
    studentPlanFor(student.userId),
    billingPlans("student", { subjectId: student.userId }),
    currentSubscription("student", student.userId),
    subjectInvoices("student", student.userId),
    paymentDetails(),
  ]);

  return (
    <PageShell>
      <PricingQuick />
      <StudentSections variant="bar" />
      <PageHeader demoIcon="star"
          title="اشتراكي والتفعيل"
          description={`خطتك الحالية: ${planContext.label} — اختر الخطة المناسبة ليك.`}
          className="mb-5 mt-5"
        />
      <ScratchReveal>
        <div style={{padding:"1.2rem",textAlign:"center",border:"1px solid rgba(47,123,255,.3)",borderRadius:16,marginBottom:"1rem"}}>
          <b>سعر برومو ثابت على أول دفعة</b>
          <p>لو معاك كود برومو من مدرسك، اكتبه عند الدفع: الذكية 99 والترم 449 والمعسكر 199 على أول دفعة بس — مش على التجديد.</p>
        </div>
      </ScratchReveal>
      <BillingClient
        audience="student"
        currentPlanLabel={planContext.label}
        plans={plansResult.plans}
        plansFromDb={plansResult.fromDb}
        subscription={subscription}
        invoices={invoices}
        paymentDetails={details}
        whatsappFallbackHref={activationHref({
          kind: "student",
          name: student.fullName,
          state: `الباقة الحالية: ${planContext.label}`,
          priceSentence: await livePriceSentence("student"),
        })}
      />
      <p className="small muted mt">
        {await livePriceSentence("student")} التفعيل يدوي على واتساب المنصة، ولو معاك كود برومو من
        مدرسك اكتبه عند الدفع عشان يتحسب لك سعر البرومو الثابت على أول دفع بس. استرداد الترم:
        إلغاء خلال 14 يومًا يسترد المدفوع ناقص الشهور المستخدمة بسعر شهري، وبعدها
        لا استرداد ويكمل الحساب لنهاية الترم.
      </p>
    </PageShell>
  );
}
