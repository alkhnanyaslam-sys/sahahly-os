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
