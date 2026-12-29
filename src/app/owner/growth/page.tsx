import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { ownerGrowth } from "@/lib/growth-server";
import { conversionPercent, type FunnelRow } from "@/lib/growth";
import { formatEGP } from "@/lib/utils";
import {Stat, OWNER_TABS, SectionTabs } from "@/components/owner/ui";
import { OwnerHead, OwnerRows } from "../_demo";
import OwnerGrowthClient, { type CommissionRow } from "@/components/growth/OwnerGrowthClient";

export const metadata: Metadata = { title: "النمو والمصادر والتحويل" };
export const dynamic = "force-dynamic";

// eslint-disable-next-line
type AnyTable = any;

function FunnelTable({ title, rows }: { title: string; rows: FunnelRow[] }) {
  return (
    <section className="nz-x-card nz-x-mb">
      <h3>{title}</h3>
      <OwnerRows
        emptyText="لسه مفيش بيانات — هتظهر مع أول تسجيلات من روابط الإحالة."
        rows={rows.map((row) => ({
          key: row.key,
          title: row.key,
          meta: `مسجل ${row.attributed} • طلب ${row.requests} • مدفوع ${row.paid} • تحويل ${conversionPercent(row.paid, row.attributed)}% • إيراد ${formatEGP(row.revenue)} • خصم ${formatEGP(row.discount)} • عمولة ${formatEGP(row.commission)}`,
          status: row.paid > 0 ? "مفعّل" : "بانتظار أول دفعة",
        }))}
      />
    </section>
  );
}

export default async function OwnerGrowthPage() {
  await requireSuperAdmin();
  const growth = await ownerGrowth();

  const teacherIds = [...new Set(growth.commissions.map((row) => String(row.teacher_id)))];
  const names = new Map<string, string>();
  if (teacherIds.length) {
    const admin = createAdminClient();
    const { data } = await (admin.from("teachers") as AnyTable)
      .select("id, name")
      .in("id", teacherIds)
      .abortSignal(ownerTimeout());
    for (const row of data ?? []) names.set(String(row.id), String(row.name));
  }
  const commissions: CommissionRow[] = growth.commissions.map((row) => ({
    id: String(row.id),
    teacherName: names.get(String(row.teacher_id)) ?? "مدرس",
    referralCode: row.referral_code ? String(row.referral_code) : null,
    paidAmount: Number(row.paid_amount || 0),
    commissionAmount: Number(row.commission_amount || 0),
    status: String(row.status),
    eligibleAt: row.eligible_at ? String(row.eligible_at) : null,
    createdAt: String(row.created_at),
  }));

  return (
    <div className="space-y-6">
      <SectionTabs active="/owner/growth" items={[...OWNER_TABS.money]} />
      <OwnerHead
        title="النمو والبرومو والعمولات"
        sub="برومو أول دفعة بأسعار ثابتة وعمولات ثابتة مؤجلة الصرف، ومتابعة الإحالات."
      />
      {!growth.ready ? (
        <section className="nz-x-card nz-x-mb">
          <p className="text-sm nz-x-soft">
            جداول النمو لسه مش متاحة على قاعدة البيانات — طبّق ترحيل 053 وحدّث الصفحة.
          </p>
        </section>
      ) : null}
      <section className="nz-x-metrics">
        <Stat label="طالب منسوب لمصدر" value={String(growth.totals.attributed)} />
        <Stat label="طلب اشتراك طالب" value={String(growth.totals.requests)} />
        <Stat label="اشتراك مدفوع" value={String(growth.totals.paid)} />
        <Stat label="تحويل مسجل ← مدفوع" value={`${conversionPercent(growth.totals.paid, growth.totals.attributed)}%`} />
        <Stat label="إيراد طلاب مدفوع" value={formatEGP(growth.totals.revenue)} />
        <Stat label="عمولات مؤجلة" value={formatEGP(growth.totals.commissionPending)} />
        <Stat label="عمولات مستحقة قابلة للصرف" value={formatEGP(growth.totals.commissionPayable)} />
      </section>
      <FunnelTable title="حسب المصدر" rows={growth.bySource} />
      <FunnelTable title="حسب كود المدرس" rows={growth.byCode} />
      <section className="nz-x-card nz-x-mb">
        <h3>عمولات المدرسين</h3>
        <OwnerGrowthClient commissions={commissions} />
      </section>
      <p className="text-sm leading-7 nz-x-muted">
        قواعد القرار من استراتيجية المبيعات: التوسع عند تحويل مسجل لمدفوع 6% على الأقل وتكلفة
        جلب طالب مدفوع لا تتجاوز 233 جنيهًا، وإيقاف أي قناة تتجاوز الحد باستمرار.
      </p>
    </div>
  );
}
