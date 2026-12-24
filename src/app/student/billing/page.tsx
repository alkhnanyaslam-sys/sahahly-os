import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { billingPlans, currentSubscription, paymentDetails, subjectInvoices } from "@/lib/billing-server";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";
import StudentSections from "@/components/student/StudentSections";
import BillingClient from "@/components/billing/BillingClient";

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
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-5xl lg:px-8">
      <StudentSections variant="bar" />
      <header className="mb-5 mt-5">
        <p className="text-xs font-semibold text-ink-muted">حسابك</p>
        <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-ink">
          اشتراكي والتفعيل
        </h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          الأسعار المعتمدة: مجاني، أو 99 جنيه في الشهر، أو 449 جنيه للترم (180 يوم)،
          والمعسكر 149 جنيه. التفعيل يدوي على واتساب المنصة، ولو معاك كود برومو من
          مدرسك اكتبه تحت قبل طلب التفعيل عشان يتحسب لك خصم 20%.
        </p>
      </header>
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
    </main>
  );
}
