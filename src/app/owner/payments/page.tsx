import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { formatMoney, getPlatformSettings } from "@/lib/platform-settings";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { namesFor, PAYMENT_LABELS, paymentQuery, table, type PaymentRow } from "@/lib/owner-people";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { formatDateAr, formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "المدفوعات" };
export const dynamic = "force-dynamic";

export default async function OwnerPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminScope("payments.view");
  const { currency } = await getPlatformSettings();
  const sp = await searchParams;
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(sp as Record<string, string>));

  const [result, totalsRes, teachersRes] = await Promise.all([
    paymentQuery(sp).range(from, to).abortSignal(ownerTimeout()),
    paymentQuery(sp).select("amount, status, month").limit(5000).abortSignal(ownerTimeout()),
    table("teachers").select("id, name").order("name").limit(500).abortSignal(ownerTimeout()),
  ]);
  const rows = (result.data ?? []) as PaymentRow[];
  const totals = (totalsRes.data ?? []) as { amount: number; status: string; month: string }[];
  const sum = (status: string) =>
    totals.filter((t) => t.status === status).reduce((s, t) => s + Number(t.amount || 0), 0);
  const byMonth = new Map<string, number>();
  for (const t of totals) {
    if (t.status === "paid") byMonth.set(t.month, (byMonth.get(t.month) ?? 0) + Number(t.amount || 0));
  }
  const monthTotals = [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  const [teacherNames, studentNames] = await Promise.all([
    namesFor("teachers", rows.map((r) => r.teacher_id)),
    namesFor("students", rows.map((r) => r.student_id)),
  ]);
  const teachers = (teachersRes.data ?? []) as { id: string; name: string }[];
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/payments" items={[{ href: "/owner/billing", label: "تفعيل واتساب" }, { href: "/owner/payments", label: "المدفوعات" }, { href: "/owner/accounts", label: "الحسابات والتفعيل" }]} />
      <PageHead
        title="المدفوعات"
        description="مدفوعات طلاب السناتر المسجلة فعليًا في جدول payments (تحصيل المدرسين من طلابهم)، مش إيرادات المنصة."
      >
        <a href={`/api/owner/payments/export?${exportQuery}`} className="btn btn-secondary">
          <Download className="h-4 w-4" aria-hidden /> تصدير المفلتر CSV
        </a>
      </PageHead>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="إجمالي المدفوع (المفلتر)" value={formatMoney(sum("paid"), currency)} />
        <Stat label="جزئي" value={formatMoney(sum("partial"), currency)} />
        <Stat label="غير مدفوع" value={formatMoney(sum("unpaid"), currency)} />
        <Stat label="عدد السجلات" value={result.count ?? rows.length} detail={totals.length >= 5000 ? "المجاميع على أول 5,000 سجل" : undefined} />
      </section>

      {monthTotals.length ? (
        <article className="card p-5">
          <h2 className="mb-3 text-lg font-extrabold text-ink">المدفوع شهريًا (حسب الفلاتر)</h2>
          <div className="flex flex-wrap gap-2">
            {monthTotals.map(([month, amount]) => (
              <span key={month} className="badge badge-quiet tabular-nums">
                {month}: {formatMoney(amount, currency)}
              </span>
            ))}
          </div>
        </article>
      ) : null}

      <FilterForm action="/owner/payments">
        <Field label="الشهر">
          <input name="month" type="month" defaultValue={sp.month ?? ""} className="input" />
        </Field>
        <Field label="الحالة">
          <select name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">الكل</option>
            <option value="paid">مدفوع</option>
            <option value="partial">جزئي</option>
            <option value="unpaid">غير مدفوع</option>
          </select>
        </Field>
        <Field label="المدرس">
          <select name="teacher" defaultValue={sp.teacher ?? ""} className="input">
            <option value="">الكل</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
      </FilterForm>

      {rows.length ? (
        <>
          <div className="card table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الشهر</th><th>المدرس</th><th>الطالب</th><th>المبلغ</th><th>الحالة</th><th>تاريخ الدفع</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="tabular-nums font-bold text-ink">{row.month}</td>
                    <td>
                      <Link href={`/owner/teachers/${row.teacher_id}`} className="font-bold text-brand-deep dark:text-blue-300 hover:underline">
                        {teacherNames.get(row.teacher_id) ?? "مدرس"}
                      </Link>
                    </td>
                    <td>{studentNames.get(row.student_id) ?? "طالب"}</td>
                    <td className="tabular-nums">{formatMoney(Number(row.amount || 0), currency)}</td>
                    <td>
                      <Tone tone={row.status === "paid" ? "success" : row.status === "partial" ? "warning" : "quiet"}>
                        {PAYMENT_LABELS[row.status] ?? row.status}
                      </Tone>
                    </td>
                    <td className="tabular-nums">{row.paid_at ? formatDateAr(row.paid_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-ink-muted">بيعرض {formatNumber(rows.length)} من {formatNumber(result.count ?? rows.length)} سجل.</p>
          <Pagination basePath="/owner/payments" page={page} pages={pageCount(result.count ?? rows.length, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState
          title="مفيش مدفوعات مسجلة"
          description="جدول payments فاضي بالفلاتر دي — المدفوعات بتتسجل لما المدرسين يسجلوا تحصيلهم من طلابهم، ومفيش بوابة دفع على المنصة لسه."
        />
      )}
    </main>
  );
}
