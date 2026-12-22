import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { ownerGrowth } from "@/lib/growth-server";
import { conversionPercent, type FunnelRow } from "@/lib/growth";
import { formatEGP } from "@/lib/utils";
import { PageHead, Stat } from "@/components/owner/ui";
import OwnerGrowthClient, { type CommissionRow } from "@/components/growth/OwnerGrowthClient";

export const metadata: Metadata = { title: "النمو والمصادر والتحويل" };
export const dynamic = "force-dynamic";

// eslint-disable-next-line
type AnyTable = any;

function FunnelTable({ title, rows }: { title: string; rows: FunnelRow[] }) {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-extrabold text-ink">{title}</h2>
      {rows.length ? (
        <div className="table-wrap">
          <table className="table-clean w-full text-sm">
            <thead>
              <tr>
                <th>المصدر/الكود</th>
                <th>مسجل</th>
                <th>طلب</th>
                <th>مدفوع</th>
                <th>تحويل</th>
                <th>إيراد</th>
                <th>خصم</th>
                <th>عمولة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td dir="auto" className="font-bold">{row.key}</td>
                  <td className="tabular-nums">{row.attributed}</td>
                  <td className="tabular-nums">{row.requests}</td>
                  <td className="tabular-nums">{row.paid}</td>
                  <td className="tabular-nums">{conversionPercent(row.paid, row.attributed)}%</td>
                  <td className="tabular-nums">{formatEGP(row.revenue)}</td>
                  <td className="tabular-nums">{formatEGP(row.discount)}</td>
                  <td className="tabular-nums">{formatEGP(row.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">لسه مفيش بيانات — هتظهر مع أول تسجيلات من روابط الإحالة.</p>
      )}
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
    createdAt: String(row.created_at),
  }));

  return (
    <div className="space-y-6">
      <PageHead
        title="النمو والمصادر والتحويل"
        description="منين بييجي الطالب، وبيتحول لمدفوع بنسبة قد إيه، وعمولات المدرسين المستحقة."
      />
      {!growth.ready ? (
        <section className="card p-5">
          <p className="text-sm text-ink-soft">
            جداول النمو لسه مش متاحة على قاعدة البيانات — طبّق ترحيل 053 وحدّث الصفحة.
          </p>
        </section>
      ) : null}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="طالب منسوب لمصدر" value={String(growth.totals.attributed)} />
        <Stat label="طلب اشتراك طالب" value={String(growth.totals.requests)} />
        <Stat label="اشتراك مدفوع" value={String(growth.totals.paid)} />
        <Stat label="تحويل مسجل ← مدفوع" value={`${conversionPercent(growth.totals.paid, growth.totals.attributed)}%`} />
        <Stat label="إيراد طلاب مدفوع" value={formatEGP(growth.totals.revenue)} />
        <Stat label="عمولات بانتظار الاعتماد" value={formatEGP(growth.totals.commissionPending)} />
      </section>
      <FunnelTable title="حسب المصدر" rows={growth.bySource} />
      <FunnelTable title="حسب كود المدرس" rows={growth.byCode} />
      <section className="card space-y-3 p-5">
        <h2 className="font-extrabold text-ink">عمولات المدرسين</h2>
        <OwnerGrowthClient commissions={commissions} />
      </section>
      <p className="text-sm leading-7 text-ink-muted">
        قواعد القرار من استراتيجية المبيعات: التوسع عند تحويل مسجل لمدفوع 6% على الأقل وتكلفة
        جلب طالب مدفوع لا تتجاوز 233 جنيهًا، وإيقاف أي قناة تتجاوز الحد باستمرار.
      </p>
    </div>
  );
}
