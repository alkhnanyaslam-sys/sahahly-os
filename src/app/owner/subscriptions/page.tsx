import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { countTable, namesFor, table } from "@/lib/owner-people";
import { studentPlans, teacherPlans } from "@/lib/plans";
import { livePriceSentence, livePricing } from "@/lib/live-pricing";
import { packagesState } from "@/lib/packages";
import { entitlementState, type EntitlementRow } from "@/lib/entitlements";
import {Field, FilterForm, Pagination, Stat, OWNER_TABS, SectionTabs } from "@/components/owner/ui";
import { OwnerCard, OwnerHead, OwnerRows } from "../_demo";
import { EntitlementActions } from "@/components/owner/people/actions";
import GrantForm from "@/components/owner/people/grant-form";
import { formatDateAr } from "@/lib/utils";

export const metadata: Metadata = { title: "الاشتراكات والباقات" };
export const dynamic = "force-dynamic";

export default async function OwnerSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminScope("subscriptions.manage");
  const sp = await searchParams;
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(sp as Record<string, string>));
  const nowIso = new Date().toISOString();

  let entQuery = table("account_entitlements").select(
    "id, kind, subject_id, status, ends_at, note, updated_at, full_access, granted_by",
    { count: "exact" }
  );
  if (sp.kind === "teacher" || sp.kind === "student") entQuery = entQuery.eq("kind", sp.kind);
  if (sp.state === "stopped") entQuery = entQuery.eq("status", "stopped");
  if (sp.state === "active") entQuery = entQuery.eq("status", "active").or(`ends_at.is.null,ends_at.gte.${nowIso}`);
  if (sp.state === "expired") entQuery = entQuery.eq("status", "active").lt("ends_at", nowIso);

  const [packages, entResult, activeCount, expiredCount, stoppedCount, fullAccessCount, plansDb, subsDb, teachersRes, studentsRes] =
    await Promise.all([
      packagesState(),
      entQuery.order("updated_at", { ascending: false }).range(from, to).abortSignal(ownerTimeout()),
      countTable("account_entitlements", (q) => q.eq("status", "active").or(`ends_at.is.null,ends_at.gte.${nowIso}`)),
      countTable("account_entitlements", (q) => q.eq("status", "active").lt("ends_at", nowIso)),
      countTable("account_entitlements", (q) => q.eq("status", "stopped")),
      countTable("account_entitlements", (q) => q.eq("full_access", true)),
      countTable("plans"),
      countTable("subscriptions"),
      table("teachers").select("id, name, phone").order("name").limit(500).abortSignal(ownerTimeout()),
      table("students").select("id, name, student_phone, parent_phone, student_code").order("name").limit(500).abortSignal(ownerTimeout()),
    ]);

  const entitlements = (entResult.data ?? []) as EntitlementRow[];
  const [teacherNames, studentNames] = await Promise.all([
    namesFor("teachers", entitlements.filter((e) => e.kind === "teacher").map((e) => e.subject_id)),
    namesFor("students", entitlements.filter((e) => e.kind === "student").map((e) => e.subject_id)),
  ]);
  // detail مميّز يفرّق الأسماء المتكررة في نموذج المنح (الاختيار بالمعرّف).
  const accounts = [
    ...((teachersRes.data ?? []) as { id: string; name: string; phone: string | null }[]).map((t) => ({
      id: t.id, kind: "teacher" as const, name: t.name, detail: t.phone,
    })),
    ...((studentsRes.data ?? []) as { id: string; name: string; student_phone: string | null; parent_phone: string | null; student_code: string | null }[]).map((s) => ({
      id: s.id, kind: "student" as const, name: s.name,
      detail: [s.student_phone ?? s.parent_phone, s.student_code ? `كود ${s.student_code}` : null].filter(Boolean).join(" • ") || null,
    })),
  ];
  const pricing = await livePricing();
  const TEACHER_PLANS = teacherPlans("EGP", pricing);
  const STUDENT_PLANS = studentPlans("EGP", pricing);
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/subscriptions" items={[...OWNER_TABS.money]} />
      <OwnerHead title="الاشتراكات والباقات" sub="إدارة الأسعار والخطط وتفعيل أو إيقاف أي باقة." extra={<>
        <a href={`/api/owner/subscriptions/export?${exportQuery}`} className="nz-x-ghost">
          <DemoIcon name="download" size={16} /> تصدير الاستحقاقات CSV
        </a>
        <Link href="/owner/accounts" className="nz-x-ghost">الحسابات والتفعيل</Link>
      </>} />
      <section className="nz-x-metrics">
        <Stat label="استحقاقات نشطة" value={activeCount} />
        <Stat label="منتهية" value={expiredCount} />
        <Stat label="موقوفة" value={stoppedCount} />
        <Stat label="وصول كامل" value={fullAccessCount} />
      </section>

      <OwnerCard className="nz-x-mb">
        <OwnerRows
          rows={[
            ...TEACHER_PLANS.map((plan) => ({
              key: `teacher-${plan.id}`,
              title: plan.name,
              meta: `السعر الحالي: ${plan.price}${plan.priceNote ? ` ${plan.priceNote}` : ""}${plan.yearly ? ` • ${plan.yearly}` : ""} • ${plan.audience}${plan.limits ? ` • ${plan.limits}` : ""}`,
              status: packages.teacher?.[plan.id] !== false ? "مفعّلة" : "موقوفة",
              actions: <Link href="/owner/accounts" className="nz-x-ghost">{packages.teacher?.[plan.id] !== false ? "إيقاف الباقة" : "تفعيل الباقة"}</Link>,
            })),
            ...STUDENT_PLANS.map((plan) => ({
              key: `student-${plan.id}`,
              title: plan.name,
              meta: `السعر الحالي: ${plan.price}${plan.priceNote ? ` ${plan.priceNote}` : ""}${plan.yearly ? ` • ${plan.yearly}` : ""} • ${plan.audience}${plan.limits ? ` • ${plan.limits}` : ""}`,
              status: packages.student?.[plan.id] !== false ? "مفعّلة" : "موقوفة",
              actions: <Link href="/owner/accounts" className="nz-x-ghost">{packages.student?.[plan.id] !== false ? "إيقاف الباقة" : "تفعيل الباقة"}</Link>,
            })),
          ]}
        />
        <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: ".9rem" }}>
          <Link href="/#pricing" className="nz-x-ghost">معاينة صفحة الأسعار للطالب والمدرس</Link>
        </div>
        <p className="small" style={{ color: "var(--x-muted)", marginTop: ".8rem" }}>
          {await livePriceSentence("student")} {await livePriceSentence("teacher")}
          استرداد الترم: إلغاء خلال 14 يومًا يسترد المدفوع ناقص الشهور المستخدمة بسعر شهري، وبعدها لا استرداد ويكمل الحساب لنهاية الترم.
          حالة التشغيل من platform_settings.packages وتتغير من صفحة الحسابات والتفعيل؛ الأسعار مصدرها الحي billing_plans وبتسمع في كل الشاشات.
        </p>
      </OwnerCard>

      <OwnerCard title="منح أو تمديد استحقاق" className="nz-x-mb"><GrantForm accounts={accounts} /></OwnerCard>

      <FilterForm action="/owner/subscriptions">
        <Field label="نوع الحساب">
          <select name="kind" defaultValue={sp.kind ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="teacher">مدرسون</option>
            <option value="student">طلاب سناتر</option>
          </select>
        </Field>
        <Field label="الحالة">
          <select name="state" defaultValue={sp.state ?? ""} className="nz-x-input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="expired">منتهي</option>
            <option value="stopped">موقوف</option>
          </select>
        </Field>
      </FilterForm>

      <OwnerCard className="nz-x-mb">
        <OwnerRows
          emptyText="مفيش استحقاقات مطابقة — لسه ما اتمنحش تفعيل لأي حساب بالفلاتر دي."
          rows={entitlements.map((row) => {
            const state = entitlementState(row);
            const name = (row.kind === "teacher" ? teacherNames : studentNames).get(row.subject_id);
            return {
              key: row.id,
              title: name ?? row.subject_id,
              meta: `${row.kind === "teacher" ? "مدرس" : "طالب سنتر"} • ينتهي ${row.ends_at ? formatDateAr(row.ends_at) : "بدون نهاية"}${row.full_access ? " • وصول كامل" : ""} • آخر تحديث ${formatDateAr(row.updated_at)}`,
              status: state.label,
              actions: (
                <EntitlementActions kind={row.kind} subjectId={row.subject_id} fullAccess={row.full_access === true} stopped={row.status === "stopped"} />
              ),
            };
          })}
        />
      </OwnerCard>
      {entitlements.length ? <Pagination basePath="/owner/subscriptions" page={page} pages={pageCount(entResult.count ?? entitlements.length, pageSize)} searchParams={sp} /> : null}

      <OwnerCard title="الفوترة وتفعيل واتساب">
        <p className="text-sm leading-6 nz-x-muted">
          قرار المنصة النهائي: مفيش بوابة دفع. كل التفعيلات عن طريق واتساب — الطلب بيتسجل في
          النظام، والدفع اليدوي بيتسجل بس لما تأكد استلامه وتعتمد من{" "}
          <Link href="/owner/billing" className="font-bold nz-x-blue-d hover:underline">صفحة الفوترة</Link>
          ، وساعتها الباقة بتتفعّل فعليًا (billing_plans / billing_subscriptions / billing_invoices).
          جدولا plans وsubscriptions القديمين فيهما{" "}
          <strong className="nz-x-ink tabular-nums">{plansDb}</strong> و
          <strong className="nz-x-ink tabular-nums">{subsDb}</strong> صف ولسه مش موصولين بالكود.
        </p>
      </OwnerCard>
    </main>
  );
}
