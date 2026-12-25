import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { billingPlans, currentSubscription, paymentDetails, subjectInvoices } from "@/lib/billing-server";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { ClipboardList } from "lucide-react";
import BillingClient from "@/components/billing/BillingClient";
import { PricingQuick } from "@/components/student/DemoBodies";

export const metadata: Metadata = { title: "اشتراكي والتفعيل" };
export const dynamic = "force-dynamic";

export default async function StudentBillingPage() {
  const student = await requireStudent();
  const [planContext, plansResult, subscription, invoices, details] = await Promise.all([
    studentPlanFor(student.userId),
    billingPlans("student"),
    currentSubscription("student", student.userId),
    subjectInvoices("student", student.userId),
    paymentDetails(),
  ]);

  return (
    <PageShell>
      <PricingQuick />
      <StudentSections variant="bar" />
      <PageHeader
          icon={ClipboardList} demoIcon="star"
          tone="blue"
          title="اشتراكي والتفعيل"
          description={`خطتك الحالية: ${planContext.label} — اختر الخطة المناسبة ليك.`}
          className="mb-5 mt-5"
        />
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
          priceSentence: priceSentence("student", null),
        })}
      />
      <p className="small muted mt">
        الأسعار المعتمدة: مجاني، أو 99 جنيه في الشهر، أو 449 جنيه للترم (180 يوم)،
        والمعسكر 149 جنيه. التفعيل يدوي على واتساب المنصة، ولو معاك كود برومو من
        مدرسك اكتبه عند الدفع عشان يتحسب لك خصم 20% على أول دفع بس. استرداد الترم:
        إلغاء خلال 14 يومًا يسترد المدفوع ناقص الشهور المستخدمة بسعر شهري، وبعدها
        لا استرداد ويكمل الحساب لنهاية الترم.
      </p>
    </PageShell>
  );
}
