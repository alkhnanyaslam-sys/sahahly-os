import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import {
  countTable,
  SUBSCRIPTION_LABELS,
  TEACHER_PLAN_LABELS,
  teacherQuery,
  type TeacherRow,
} from "@/lib/owner-people";
import { Field, FilterForm, Pagination, Stat, SectionTabs } from "@/components/owner/ui";
import { OwnerCard, OwnerHead, OwnerRows } from "../_demo";
import { formatDateAr } from "@/lib/utils";

export const metadata: Metadata = { title: "المدرسون" };
export const dynamic = "force-dynamic";

export default async function OwnerTeachersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminScope("users.view");
  const sp = await searchParams;
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(sp as Record<string, string>));
  const [result, total, active, trial, expired, suspended] = await Promise.all([
    teacherQuery(sp).range(from, to).abortSignal(ownerTimeout()),
    countTable("teachers"),
    countTable("teachers", (q) => q.eq("subscription_status", "active").eq("is_suspended", false)),
    countTable("teachers", (q) => q.eq("subscription_status", "trial").eq("is_suspended", false)),
    countTable("teachers", (q) => q.eq("subscription_status", "expired").eq("is_suspended", false)),
    countTable("teachers", (q) => q.eq("is_suspended", true)),
  ]);
  const rows = (result.data ?? []) as TeacherRow[];
  const filteredTotal = result.count ?? rows.length;
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/teachers" items={[{ href: "/owner/students", label: "الطلاب" }, { href: "/owner/teachers", label: "المدرسون" }, { href: "/owner/users", label: "كل المستخدمين" }]} />
      <OwnerHead title="المدرسون" sub="اعتماد المدرسين وإيقاف الحسابات ومتابعة الخطط." extra={
        <a href={`/api/owner/teachers/export?${exportQuery}`} className="nz-x-ghost">
          <DemoIcon name="download" size={16} /> تصدير المفلتر CSV
        </a>
      } />
      <section className="nz-x-metrics">
        <Stat label="إجمالي المدرسين" value={total} />
        <Stat label="اشتراك نشط" value={active} />
        <Stat label="تجريبي" value={trial} />
        <Stat label="منتهي" value={expired} />
        <Stat label="موقوف" value={suspended} />
      </section>
      <FilterForm action="/owner/teachers">
        <Field label="بحث بالاسم أو الهاتف أو المادة">
          <input name="q" defaultValue={sp.q ?? ""} className="nz-x-input" placeholder="ابحث…" />
        </Field>
        <Field label="الباقة">
          <select name="plan" defaultValue={sp.plan ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="starter">البداية</option>
            <option value="pro">الاحتراف</option>
            <option value="center">السنتر والمؤسسات</option>
          </select>
        </Field>
        <Field label="حالة الاشتراك">
          <select name="status" defaultValue={sp.status ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="trial">تجريبي</option>
            <option value="expired">منتهي</option>
            <option value="suspended">موقوف</option>
          </select>
        </Field>
        <Field label="الترتيب">
          <select name="sort" defaultValue={sp.sort ?? "newest"} className="nz-x-input">
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
            <option value="name">بالاسم</option>
          </select>
        </Field>
      </FilterForm>
      <OwnerCard>
        <OwnerRows
          emptyText="مفيش مدرسين مطابقين — جرّب تخفف الفلاتر أو تغيّر كلمة البحث."
          rows={rows.map((row) => ({
            key: row.id,
            title: row.name,
            meta: `${row.subject ?? "—"} • ${TEACHER_PLAN_LABELS[row.plan] ?? row.plan} • ${row.phone ?? "—"}${row.trial_ends_at ? ` • نهاية التجربة ${formatDateAr(row.trial_ends_at)}` : ""} • سجّل ${formatDateAr(row.created_at)}`,
            status: row.is_suspended ? "موقوف" : (SUBSCRIPTION_LABELS[row.subscription_status] ?? row.subscription_status),
            actions: <Link href={`/owner/teachers/${row.id}`} className="nz-x-ghost">التفاصيل / تفعيل وإيقاف</Link>,
          }))}
        />
      </OwnerCard>
      {rows.length ? <Pagination basePath="/owner/teachers" page={page} pages={pageCount(filteredTotal, pageSize)} searchParams={sp} /> : null}
    </main>
  );
}
