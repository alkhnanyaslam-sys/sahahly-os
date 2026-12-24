import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { pageCount, parsePage } from "@/lib/owner-center";
import { countTable, fetchPeople, parsePeopleFilters } from "@/lib/owner-people";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Stat, SectionTabs } from "@/components/owner/ui";
import UsersTable from "@/components/owner/people/users-table";

export const metadata: Metadata = { title: "الأشخاص" };
export const dynamic = "force-dynamic";

export default async function OwnerUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminScope("users.view");
  const sp = await searchParams;
  const filters = parsePeopleFilters(sp);
  const { page, pageSize } = parsePage(new URLSearchParams(sp as Record<string, string>));
  const [{ rows, total, capped }, teachers, platform, center] = await Promise.all([
    fetchPeople(filters, page, pageSize),
    countTable("teachers"),
    countTable("student_profiles", undefined, "user_id"),
    countTable("students"),
  ]);
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/users" items={[{ href: "/owner/students", label: "الطلاب" }, { href: "/owner/teachers", label: "المدرسون" }, { href: "/owner/users", label: "كل المستخدمين" }]} />
      <PageHead
        title="الأشخاص"
        description="كل حسابات المنصة في مكان واحد: المدرسون وطلاب المنصة وطلاب السناتر، ببحث وفلترة وتصدير."
      />
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label="مدرسون" value={teachers} href="/owner/teachers" />
        <Stat label="طلاب منصة" value={platform} href="/owner/students" />
        <Stat label="طلاب سناتر" value={center} href="/owner/students?tab=center" />
      </section>
      <FilterForm action="/owner/users">
        <Field label="بحث بالاسم أو الهاتف">
          <input name="q" defaultValue={sp.q ?? ""} className="input" placeholder="اسم أو رقم هاتف…" />
        </Field>
        <Field label="النوع">
          <select name="type" defaultValue={filters.type} className="input">
            <option value="all">الكل</option>
            <option value="teacher">مدرسون</option>
            <option value="platform">طلاب منصة</option>
            <option value="center">طلاب سناتر</option>
          </select>
        </Field>
        <Field label="الحالة">
          <select name="status" defaultValue={filters.status} className="input">
            <option value="all">الكل</option>
            <option value="active">نشط</option>
            <option value="trial">تجريبي (مدرسون)</option>
            <option value="expired">منتهي (مدرسون)</option>
            <option value="suspended">موقوف</option>
            <option value="inactive">غير نشط (سناتر)</option>
          </select>
        </Field>
        <Field label="الترتيب">
          <select name="sort" defaultValue={filters.sort} className="input">
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
            <option value="name">بالاسم</option>
          </select>
        </Field>
        <Field label="من تاريخ">
          <input name="from" type="date" defaultValue={filters.from} className="input" />
        </Field>
        <Field label="إلى تاريخ">
          <input name="to" type="date" defaultValue={filters.to} className="input" />
        </Field>
      </FilterForm>
      {capped ? (
        <p className="alert alert-warning text-sm">
          النتائج كبيرة: العرض والتصدير بيغطوا أول 1,000 من كل نوع بعد الفلترة — ضيّق الفلاتر للوصول للباقي. الإجمالي المعروض من القاعدة فعلي.
        </p>
      ) : null}
      {rows.length ? (
        <>
          <p className="text-sm text-ink-muted">الإجمالي بعد الفلترة: <strong className="text-ink tabular-nums">{total.toLocaleString("en-US")}</strong></p>
          <UsersTable rows={rows} exportQuery={exportQuery} />
          <Pagination basePath="/owner/users" page={page} pages={pageCount(total, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState title="مفيش نتائج مطابقة" description="جرّب تخفف الفلاتر أو تغيّر كلمة البحث." />
      )}
    </main>
  );
}
