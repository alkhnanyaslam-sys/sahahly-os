import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import {
  centerStudentQuery,
  countTable,
  LANGUAGE_LABELS,
  namesFor,
  platformStudentQuery,
  table,
  type CenterStudentRow,
  type PlatformStudentRow,
} from "@/lib/owner-people";
import { STUDENT_PLAN_LABELS, normalizeStudentPlan } from "@/lib/plan-limits";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { CenterStudentToggle } from "@/components/owner/people/actions";
import { formatDateAr } from "@/lib/utils";

export const metadata: Metadata = { title: "الطلاب" };
export const dynamic = "force-dynamic";

export default async function OwnerStudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminScope("users.view");
  const sp = await searchParams;
  const tab = sp.tab === "center" ? "center" : "platform";
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(sp as Record<string, string>));
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  const [platformTotal, centerTotal, smart, camp] = await Promise.all([
    countTable("student_profiles", undefined, "user_id"),
    countTable("students"),
    countTable("student_profiles", (q) => q.eq("plan", "smart"), "user_id"),
    countTable("student_profiles", (q) => q.eq("plan", "camp"), "user_id"),
  ]);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/students" items={[{ href: "/owner/students", label: "الطلاب" }, { href: "/owner/teachers", label: "المدرسون" }, { href: "/owner/users", label: "كل المستخدمين" }]} />
      <PageHead title="الطلاب" description="طلاب المنصة (حسابات ذاتية) وطلاب السناتر (تابعون لمدرسين).">
        <a href={`/api/owner/students/export?${exportQuery}`} className="btn btn-secondary">
          <Download className="h-4 w-4" aria-hidden /> تصدير المفلتر CSV
        </a>
      </PageHead>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="طلاب منصة" value={platformTotal} href="/owner/students" />
        <Stat label="باقة ذكية" value={smart} />
        <Stat label="معسكر التفوق" value={camp} />
        <Stat label="طلاب سناتر" value={centerTotal} href="/owner/students?tab=center" />
      </section>
      <nav className="flex flex-wrap gap-2" aria-label="نوع الطلاب">
        <Link href="/owner/students" className={tab === "platform" ? "btn btn-primary" : "btn btn-secondary"}>طلاب المنصة</Link>
        <Link href="/owner/students?tab=center" className={tab === "center" ? "btn btn-primary" : "btn btn-secondary"}>طلاب السناتر</Link>
      </nav>
      {tab === "platform" ? (
        <PlatformTab sp={sp} page={page} pageSize={pageSize} from={from} to={to} />
      ) : (
        <CenterTab sp={sp} page={page} pageSize={pageSize} from={from} to={to} />
      )}
    </main>
  );
}

async function PlatformTab({
  sp, page, pageSize, from, to,
}: {
  sp: Record<string, string | undefined>; page: number; pageSize: number; from: number; to: number;
}) {
  const [result, stagesRes] = await Promise.all([
    platformStudentQuery(sp).range(from, to).abortSignal(ownerTimeout()),
    table("student_profiles").select("stage_id").not("stage_id", "is", null).limit(1000).abortSignal(ownerTimeout()),
  ]);
  const rows = (result.data ?? []) as PlatformStudentRow[];
  const stages = [...new Set(((stagesRes.data ?? []) as { stage_id: string }[]).map((r) => r.stage_id))];
  return (
    <div className="space-y-6">
      <FilterForm action="/owner/students">
        <Field label="بحث بالاسم أو واتساب">
          <input name="q" defaultValue={sp.q ?? ""} className="input" placeholder="ابحث…" />
        </Field>
        <Field label="الباقة">
          <select name="plan" defaultValue={sp.plan ?? ""} className="input">
            <option value="">الكل</option>
            <option value="free">الباقة المجانية</option>
            <option value="smart">المذاكرة الذكية</option>
            <option value="camp">معسكر التفوق</option>
          </select>
        </Field>
        <Field label="المرحلة">
          <select name="stage" defaultValue={sp.stage ?? ""} className="input">
            <option value="">الكل</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="لغة الدراسة">
          <select name="language" defaultValue={sp.language ?? ""} className="input">
            <option value="">الكل</option>
            <option value="ar">العربية</option>
            <option value="en">الإنجليزية</option>
            <option value="fr">الفرنسية</option>
            <option value="de">الألمانية</option>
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
                <tr><th>الاسم</th><th>واتساب</th><th>الباقة</th><th>المرحلة / الصف</th><th>اللغة</th><th>الدولة</th><th>التسجيل</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.user_id}>
                    <td className="font-bold text-ink">{row.full_name}</td>
                    <td dir="ltr" className="text-left tabular-nums">{row.whatsapp ?? "—"}</td>
                    <td>
                      <Tone tone={normalizeStudentPlan(row.plan) === "free" ? "quiet" : "brand"}>
                        {STUDENT_PLAN_LABELS[normalizeStudentPlan(row.plan)]}
                      </Tone>
                    </td>
                    <td className="text-ink-muted">{[row.stage_id, row.grade_id].filter(Boolean).join(" / ") || "—"}</td>
                    <td>{LANGUAGE_LABELS[row.study_language ?? ""] ?? row.study_language ?? "—"}</td>
                    <td>{row.country ?? "—"}</td>
                    <td className="tabular-nums">{formatDateAr(row.created_at)}</td>
                    <td><Link href={`/owner/students/${row.user_id}`} className="btn btn-ghost">التفاصيل</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/owner/students" page={page} pages={pageCount(result.count ?? rows.length, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState title="مفيش طلاب منصة مطابقين" description="جرّب تخفف الفلاتر أو تغيّر كلمة البحث." />
      )}
    </div>
  );
}

async function CenterTab({
  sp, page, pageSize, from, to,
}: {
  sp: Record<string, string | undefined>; page: number; pageSize: number; from: number; to: number;
}) {
  const result = await centerStudentQuery(sp).range(from, to).abortSignal(ownerTimeout());
  const rows = (result.data ?? []) as CenterStudentRow[];
  const teachers = await namesFor("teachers", rows.map((r) => r.teacher_id));
  return (
    <div className="space-y-6">
      <FilterForm action="/owner/students">
        <input type="hidden" name="tab" value="center" />
        <Field label="بحث بالاسم أو الهاتف أو الكود">
          <input name="q" defaultValue={sp.q ?? ""} className="input" placeholder="ابحث…" />
        </Field>
        <Field label="الحالة">
          <select name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="inactive">موقوف</option>
          </select>
        </Field>
        <Field label="الترتيب">
          <select name="sort" defaultValue={sp.sort ?? "newest"} className="input">
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
          </select>
        </Field>
      </FilterForm>
      {rows.length ? (
        <>
          <div className="card table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الاسم</th><th>الكود</th><th>الهاتف</th><th>المدرس</th><th>الحالة</th><th>التسجيل</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="font-bold text-ink">{row.name}</td>
                    <td className="tabular-nums">{row.student_code ?? "—"}</td>
                    <td dir="ltr" className="text-left tabular-nums">{row.student_phone ?? row.parent_phone ?? "—"}</td>
                    <td>
                      <Link href={`/owner/teachers/${row.teacher_id}`} className="font-bold text-brand-deep dark:text-blue-300 hover:underline">
                        {teachers.get(row.teacher_id) ?? "مدرس"}
                      </Link>
                    </td>
                    <td><Tone tone={row.is_active ? "success" : "quiet"}>{row.is_active ? "نشط" : "موقوف"}</Tone></td>
                    <td className="tabular-nums">{formatDateAr(row.created_at)}</td>
                    <td><CenterStudentToggle id={row.id} name={row.name} isActive={row.is_active} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/owner/students" page={page} pages={pageCount(result.count ?? rows.length, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState title="مفيش طلاب سناتر مطابقين" description="جرّب تخفف الفلاتر أو تغيّر كلمة البحث." />
      )}
    </div>
  );
}
