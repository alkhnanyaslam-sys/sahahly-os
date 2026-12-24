import { CreditCard } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizePlan } from "@/lib/plan-limits";
import { billingPlans, currentSubscription, paymentDetails, subjectInvoices } from "@/lib/billing-server";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";
import PageHeader from "@/components/dashboard/PageHeader";
import BillingClient from "@/components/billing/BillingClient";

export const metadata: Metadata = { title: "فواتير الاشتراك" };
export const dynamic = "force-dynamic";

const TEACHER_LABELS: Record<string, string> = {
  starter: "البداية",
  pro: "الاحتراف",
  center: "السنتر والمؤسسات",
};

export default async function TeacherBillingPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");
  if (auth.role !== "owner") redirect("/dashboard");

  const admin = createAdminClient();
  const [teacherResult, plansResult, subscription, invoices, details] = await Promise.all([
    // eslint-disable-next-line
    (admin.from("teachers") as any)
      .select("plan, subscription_status, trial_ends_at")
      .eq("id", auth.teacherId)
      .maybeSingle(),
    billingPlans("teacher"),
    currentSubscription("teacher", auth.teacherId),
    subjectInvoices("teacher", auth.teacherId),
    paymentDetails(),
  ]);
  const teacher = teacherResult.data as {
    plan: string | null;
    subscription_status: string | null;
    trial_ends_at: string | null;
  } | null;
  const currentLabel = TEACHER_LABELS[normalizePlan(teacher?.plan)] ?? "البداية";

  return (
    <div className="space-y-5">
      <PageHeader
        icon={CreditCard}
        tone="violet"
        title="فواتير الاشتراك"
        subtitle="باقتك الحالية وفواتيرها وطلبات التفعيل أو التجديد وإثباتات الدفع، عن طريق واتساب المنصة."
      />
      <BillingClient
        audience="teacher"
        currentPlanLabel={currentLabel}
        plans={plansResult.plans}
        plansFromDb={plansResult.fromDb}
        subscription={subscription}
        invoices={invoices}
        paymentDetails={details}
        whatsappFallbackHref={activationHref({
          kind: "teacher",
          name: auth.name,
          state: `الباقة الحالية: ${currentLabel}`,
          priceSentence: priceSentence("teacher", null),
        })}
      />
    </div>
  );
}
