import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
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
import { Field, FilterForm, Pagination, Stat, SectionTabs } from "@/components/owner/ui";
import { OwnerCard, OwnerHead, OwnerRows } from "../_demo";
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
    <main className="space-y-4">
      <SectionTabs active="/owner/students" items={[{ href: "/owner/students", label: "الطلاب" }, { href: "/owner/teachers", label: "المدرسون" }, { href: "/owner/users", label: "كل المستخدمين" }]} />
      <OwnerHead title="الطلاب" sub="تفعيل وإيقاف الحسابات وإعادة تعيين كلمة السر، وتعديل بيانات الصف من لوحة المالك فقط." extra={
        <a href={`/api/owner/students/export?${exportQuery}`} className="nz-x-ghost">
          <DemoIcon name="download" size={16} /> تصدير المفلتر CSV
        </a>
      } />
      <OwnerCard title="بيانات الصف مقفولة — مالك فقط" icon="lock" className="nz-x-mb">
        <p className="card-sub">صف الطالب ونظامه وشعبته مقفولين في حسابه بعد الإعداد، والتعديل متاح هنا في لوحة المالك فقط من تفاصيل كل طالب، مع تأكيد وسجل نشاط ودون إفصاح للطالب.</p>
        <Link href="/owner/students" className="nz-x-btn sm" style={{ marginTop: ".8rem" }}>
          <DemoIcon name="pen" size={16} /> تعديل الصف والبيانات من تفاصيل الطالب
        </Link>
      </OwnerCard>
      <section className="nz-x-metrics">
        <Stat label="طلاب منصة" value={platformTotal} href="/owner/students" />
        <Stat label="باقة ذكية" value={smart} />
        <Stat label="معسكر التفوق" value={camp} />
        <Stat label="طلاب سناتر" value={centerTotal} href="/owner/students?tab=center" />
      </section>
      <nav className="nz-x-quick" aria-label="نوع الطلاب">
        <Link href="/owner/students" className={tab === "platform" ? "nz-x-btn sm" : "nz-x-ghost"}>طلاب المنصة</Link>
        <Link href="/owner/students?tab=center" className={tab === "center" ? "nz-x-btn sm" : "nz-x-ghost"}>طلاب السناتر</Link>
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
          <input name="q" defaultValue={sp.q ?? ""} className="nz-x-input" placeholder="ابحث…" />
        </Field>
        <Field label="الباقة">
          <select name="plan" defaultValue={sp.plan ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="free">الباقة المجانية</option>
            <option value="smart">المذاكرة الذكية</option>
            <option value="camp">معسكر التفوق</option>
          </select>
        </Field>
        <Field label="المرحلة">
          <select name="stage" defaultValue={sp.stage ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="لغة الدراسة">
          <select name="language" defaultValue={sp.language ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="ar">العربية</option>
            <option value="en">الإنجليزية</option>
            <option value="fr">الفرنسية</option>
            <option value="de">الألمانية</option>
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
          emptyText="مفيش طلاب منصة مطابقين — جرّب تخفف الفلاتر أو تغيّر كلمة البحث."
          rows={rows.map((row) => ({
            key: row.user_id,
            title: row.full_name,
            meta: `${[row.stage_id, row.grade_id].filter(Boolean).join(" / ") || "—"} • ${LANGUAGE_LABELS[row.study_language ?? ""] ?? row.study_language ?? "—"} • ${row.country ?? "—"} • واتساب ${row.whatsapp ?? "—"} • سجّل ${formatDateAr(row.created_at)}`,
            status: STUDENT_PLAN_LABELS[normalizeStudentPlan(row.plan)],
            actions: (
              <>
                <Link href={`/owner/students/${row.user_id}`} className="nz-x-ghost"><DemoIcon name="pen" size={15} /> تعديل الصف والبيانات</Link>
                <Link href={`/owner/students/${row.user_id}`} className="nz-x-ghost">التفاصيل</Link>
              </>
            ),
          }))}
        />
      </OwnerCard>
      {rows.length ? <Pagination basePath="/owner/students" page={page} pages={pageCount(result.count ?? rows.length, pageSize)} searchParams={sp} /> : null}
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
          <input name="q" defaultValue={sp.q ?? ""} className="nz-x-input" placeholder="ابحث…" />
        </Field>
        <Field label="الحالة">
          <select name="status" defaultValue={sp.status ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="inactive">موقوف</option>
          </select>
        </Field>
        <Field label="الترتيب">
          <select name="sort" defaultValue={sp.sort ?? "newest"} className="nz-x-input">
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
          </select>
        </Field>
      </FilterForm>
      <OwnerCard>
        <OwnerRows
          emptyText="مفيش طلاب سناتر مطابقين — جرّب تخفف الفلاتر أو تغيّر كلمة البحث."
          rows={rows.map((row) => ({
            key: row.id,
            title: row.name,
            meta: `كود ${row.student_code ?? "—"} • ${row.student_phone ?? row.parent_phone ?? "—"} • المدرس: ${teachers.get(row.teacher_id) ?? "مدرس"} • سجّل ${formatDateAr(row.created_at)}`,
            status: row.is_active ? "نشط" : "موقوف",
            actions: (
              <>
                <Link href={`/owner/teachers/${row.teacher_id}`} className="nz-x-ghost">عرض المدرس</Link>
                <CenterStudentToggle id={row.id} name={row.name} isActive={row.is_active} />
              </>
            ),
          }))}
        />
      </OwnerCard>
      {rows.length ? <Pagination basePath="/owner/students" page={page} pages={pageCount(result.count ?? rows.length, pageSize)} searchParams={sp} /> : null}
    </div>
  );
}
