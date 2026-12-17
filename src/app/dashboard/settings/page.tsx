import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import PaymentDetailsForm from "@/components/dashboard/PaymentDetailsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("payment_number, payment_wallet")
    .eq("id", auth.teacherId)
    .maybeSingle<{ payment_number: string | null; payment_wallet: string | null }>();

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإعدادات"
        subtitle="رقم التحويل والمحفظة اللي الطالب بيشوفهم في صفحة الدفع."
      />
      <PaymentDetailsForm
        paymentNumber={teacher?.payment_number ?? ""}
        paymentWallet={teacher?.payment_wallet ?? ""}
      />
    </div>
  );
}
