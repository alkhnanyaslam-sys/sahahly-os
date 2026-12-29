import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { OWNER_TABS, SectionTabs } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import { revenueAdjustments } from "@/lib/billing-server";
import { revenueOf, type BillingInvoice } from "@/lib/billing";
import { formatDateAr, formatEGP } from "@/lib/utils";
import OwnerRevenueClient from "@/components/billing/OwnerRevenueClient";

export const metadata: Metadata = { title: "الإيرادات" };
export const dynamic = "force-dynamic";

// eslint-disable-next-line
type AnyTable = any;

/**
 * قسم الإيرادات: فواتير مدفوعة ثابتة + بنود تسوية يعدّلها المالك في
 * أي وقت بسجل تدقيق. الباقات والبرومو تبويبات في نفس القسم المدمج.
 */
export default async function OwnerRevenuePage() {
  await requireAdminScope("payments.view");
  const admin = createAdminClient();

  const [paidRes, recentRes, adjustments] = await Promise.all([
    (admin.from("billing_invoices") as AnyTable)
      .select("status, amount, method, audience")
      .eq("status", "paid")
      .limit(10000)
      .abortSignal(ownerTimeout()),
    (admin.from("billing_invoices") as AnyTable)
      .select("id, invoice_number, audience, plan_name, amount, method, created_at")
      .eq("status", "paid")
      .order("created_at", { ascending: false })
      .limit(30)
      .abortSignal(ownerTimeout()),
    revenueAdjustments(),
  ]);

  const paid = (paidRes.data ?? []) as (Pick<BillingInvoice, "status" | "amount" | "method"> & {
    audience: string;
  })[];
  const invoiceRevenue = revenueOf(paid);
  const teacherRevenue = revenueOf(paid.filter((row) => row.audience === "teacher"));
  const studentRevenue = revenueOf(paid.filter((row) => row.audience === "student"));
  const recent = (recentRes.data ?? []) as Record<string, unknown>[];

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/revenue" items={[...OWNER_TABS.money]} />
      <OwnerHead
        title="الإيرادات"
        sub={`فواتير مدفوعة: مدرسون ${formatEGP(teacherRevenue)} وطلاب ${formatEGP(studentRevenue)} — وبنود تسوية تعدّلها في أي وقت.`}
      />

      <OwnerRevenueClient invoiceRevenue={invoiceRevenue} adjustments={adjustments} />

      <section className="nz-x-card nz-x-mb">
        <h3>آخر الفواتير المدفوعة</h3>
        <p className="text-sm nz-x-muted">
          الفاتورة الحقيقية ثابتة؛ أي تصحيح بيتم كبند تسوية فوق عشان السجل يفضل صادق.
        </p>
        {recent.length ? (
          <ul className="divide-y nz-x-divide text-sm">
            {recent.map((invoice) => (
              <li
                key={String(invoice.id)}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <span className="font-semibold nz-x-ink">
                  {String(invoice.plan_name)}
                  <span className="nz-x-muted">
                    {" "}
                    · {invoice.audience === "teacher" ? "مدرس" : "طالب"} ·{" "}
                    {formatEGP(Number(invoice.amount || 0))}
                    {invoice.method === "owner_grant" ? " · منح إداري (مش إيراد)" : ""}
                  </span>
                </span>
                <span className="nz-x-muted">
                  {String(invoice.invoice_number ?? "")} ·{" "}
                  {formatDateAr(String(invoice.created_at))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm nz-x-muted">لسه مفيش فواتير مدفوعة.</p>
        )}
      </section>
    </main>
  );
}
