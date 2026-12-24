import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import {
  countTable,
  SUBSCRIPTION_LABELS,
  TEACHER_PLAN_LABELS,
  teacherQuery,
  type TeacherRow,
} from "@/lib/owner-people";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Stat, Tone, SectionTabs } from "@/components/owner/ui";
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
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/teachers" items={[{ href: "/owner/students", label: "الطلاب" }, { href: "/owner/teachers", label: "المدرسون" }, { href: "/owner/users", label: "كل المستخدمين" }]} />
      <PageHead title="المدرسون" description="حسابات المدرسين وباقاتهم وحالة اشتراكهم.">
        <a href={`/api/owner/teachers/export?${exportQuery}`} className="btn btn-secondary">
          <Download className="h-4 w-4" aria-hidden /> تصدير المفلتر CSV
        </a>
      </PageHead>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="إجمالي المدرسين" value={total} />
        <Stat label="اشتراك نشط" value={active} />
        <Stat label="تجريبي" value={trial} />
        <Stat label="منتهي" value={expired} />
        <Stat label="موقوف" value={suspended} />
      </section>
      <FilterForm action="/owner/teachers">
        <Field label="بحث بالاسم أو الهاتف أو المادة">
          <input name="q" defaultValue={sp.q ?? ""} className="input" placeholder="ابحث…" />
        </Field>
        <Field label="الباقة">
          <select name="plan" defaultValue={sp.plan ?? ""} className="input">
            <option value="">الكل</option>
            <option value="starter">البداية</option>
            <option value="pro">الاحتراف</option>
            <option value="center">السنتر والمؤسسات</option>
          </select>
        </Field>
        <Field label="حالة الاشتراك">
          <select name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="trial">تجريبي</option>
            <option value="expired">منتهي</option>
            <option value="suspended">موقوف</option>
          </select>
        </Field>
        <Field label="الترتيب">
          <select name="sort" defaultValue={sp.sort ?? "newest"} className="input">
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
            <option value="name">بالاسم</option>
          </select>
        </Field>
      </FilterForm>
      {rows.length ? (
        <>
          <div className="card table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الاسم</th><th>المادة</th><th>الهاتف</th><th>الباقة</th><th>الاشتراك</th><th>نهاية التجربة</th><th>التسجيل</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="font-bold text-ink">{row.name}</td>
                    <td>{row.subject ?? "—"}</td>
                    <td dir="ltr" className="text-left tabular-nums">{row.phone ?? "—"}</td>
                    <td><Tone tone="brand">{TEACHER_PLAN_LABELS[row.plan] ?? row.plan}</Tone></td>
                    <td>
                      {row.is_suspended ? (
                        <Tone tone="danger">موقوف</Tone>
                      ) : (
                        <Tone tone={row.subscription_status === "active" ? "success" : row.subscription_status === "trial" ? "warning" : "quiet"}>
                          {SUBSCRIPTION_LABELS[row.subscription_status] ?? row.subscription_status}
                        </Tone>
                      )}
                    </td>
                    <td className="tabular-nums">{row.trial_ends_at ? formatDateAr(row.trial_ends_at) : "—"}</td>
                    <td className="tabular-nums">{formatDateAr(row.created_at)}</td>
                    <td><Link href={`/owner/teachers/${row.id}`} className="btn btn-ghost">التفاصيل</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/owner/teachers" page={page} pages={pageCount(filteredTotal, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState title="مفيش مدرسين مطابقين" description="جرّب تخفف الفلاتر أو تغيّر كلمة البحث." />
      )}
    </main>
  );
}
