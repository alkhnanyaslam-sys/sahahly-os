import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { countTable, namesFor, table } from "@/lib/owner-people";
import { STUDENT_PLANS, TEACHER_PLANS, type Plan } from "@/lib/plans";
import { packagesState } from "@/lib/packages";
import { entitlementState, type EntitlementRow } from "@/lib/entitlements";
import { EmptyState, Field, FilterForm, PageHead, Pagination, Stat, Tone } from "@/components/owner/ui";
import { EntitlementActions } from "@/components/owner/people/actions";
import GrantForm from "@/components/owner/people/grant-form";
import { formatDateAr } from "@/lib/utils";

export const metadata: Metadata = { title: "الاشتراكات والباقات" };
export const dynamic = "force-dynamic";

function PlanCard({ plan, enabled }: { plan: Plan; enabled: boolean }) {
  return (
    <article className="card space-y-2 p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-extrabold text-ink">{plan.name}</h3>
        <Tone tone={enabled ? "success" : "danger"}>{enabled ? "شغالة" : "مقفولة"}</Tone>
      </div>
      <p className="text-sm text-ink-muted">{plan.audience}</p>
      <p className="text-xl font-extrabold text-ink">
        {plan.price} {plan.priceNote ? <span className="text-sm font-bold text-ink-muted">{plan.priceNote}</span> : null}
      </p>
      {plan.yearly ? <p className="text-sm text-ink-muted">{plan.yearly}</p> : null}
      {plan.limits ? <p className="text-sm font-bold text-ink">{plan.limits}</p> : null}
      <ul className="list-inside list-disc space-y-1 text-sm text-ink-muted">
        {plan.features.map((f) => <li key={f}>{f}</li>)}
      </ul>
    </article>
  );
}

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
      table("teachers").select("id, name").order("name").limit(500).abortSignal(ownerTimeout()),
      table("students").select("id, name").order("name").limit(500).abortSignal(ownerTimeout()),
    ]);

  const entitlements = (entResult.data ?? []) as EntitlementRow[];
  const [teacherNames, studentNames] = await Promise.all([
    namesFor("teachers", entitlements.filter((e) => e.kind === "teacher").map((e) => e.subject_id)),
    namesFor("students", entitlements.filter((e) => e.kind === "student").map((e) => e.subject_id)),
  ]);
  const accounts = [
    ...((teachersRes.data ?? []) as { id: string; name: string }[]).map((t) => ({ id: t.id, kind: "teacher" as const, name: t.name })),
    ...((studentsRes.data ?? []) as { id: string; name: string }[]).map((s) => ({ id: s.id, kind: "student" as const, name: s.name })),
  ];
  const exportQuery = new URLSearchParams(
    Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]
  ).toString();

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHead
        title="الاشتراكات والباقات"
        description="الباقات كما هي معرفة في الكود (plans.ts / pricing.ts / plan-limits.ts)، وحالة تشغيلها، واستحقاقات الحسابات الفعلية."
      >
        <a href={`/api/owner/subscriptions/export?${exportQuery}`} className="btn btn-secondary">
          <Download className="h-4 w-4" aria-hidden /> تصدير الاستحقاقات CSV
        </a>
        <Link href="/owner/accounts" className="btn btn-ghost">الحسابات والتفعيل</Link>
      </PageHead>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="استحقاقات نشطة" value={activeCount} />
        <Stat label="منتهية" value={expiredCount} />
        <Stat label="موقوفة" value={stoppedCount} />
        <Stat label="وصول كامل" value={fullAccessCount} />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold text-ink">باقات المدرس</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {TEACHER_PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} enabled={packages.teacher?.[plan.id] !== false} />
          ))}
        </div>
        <h2 className="pt-2 text-xl font-extrabold text-ink">باقات الطالب</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {STUDENT_PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} enabled={packages.student?.[plan.id] !== false} />
          ))}
        </div>
        <p className="text-sm text-ink-muted">
          حالة التشغيل بتتقرا من platform_settings.packages وبتتغير من{" "}
          <Link href="/owner/accounts" className="font-bold text-sky-700 hover:underline">صفحة الحسابات والتفعيل</Link>.
          الأسعار والحدود مصدرها الكود، فأي تعديل عليها بيتم في pricing.ts وplan-limits.ts مش من هنا.
        </p>
      </section>

      <article className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">منح أو تمديد استحقاق</h2>
        <GrantForm accounts={accounts} />
      </article>

      <FilterForm action="/owner/subscriptions">
        <Field label="نوع الحساب">
          <select name="kind" defaultValue={sp.kind ?? ""} className="input">
            <option value="">الكل</option>
            <option value="teacher">مدرسون</option>
            <option value="student">طلاب سناتر</option>
          </select>
        </Field>
        <Field label="الحالة">
          <select name="state" defaultValue={sp.state ?? ""} className="input">
            <option value="">الكل</option>
            <option value="active">نشط</option>
            <option value="expired">منتهي</option>
            <option value="stopped">موقوف</option>
          </select>
        </Field>
      </FilterForm>

      {entitlements.length ? (
        <>
          <div className="card table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الحساب</th><th>النوع</th><th>الحالة</th><th>ينتهي في</th><th>وصول كامل</th><th>آخر تحديث</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                {entitlements.map((row) => {
                  const state = entitlementState(row);
                  const name = (row.kind === "teacher" ? teacherNames : studentNames).get(row.subject_id);
                  return (
                    <tr key={row.id}>
                      <td className="font-bold text-ink">
                        {name ? (
                          <Link href={row.kind === "teacher" ? `/owner/teachers/${row.subject_id}` : "/owner/students?tab=center"} className="hover:underline">
                            {name}
                          </Link>
                        ) : row.subject_id}
                      </td>
                      <td>{row.kind === "teacher" ? "مدرس" : "طالب سنتر"}</td>
                      <td>
                        <Tone tone={state.key === "active" ? "success" : state.key === "stopped" ? "danger" : "quiet"}>
                          {state.label}
                        </Tone>
                      </td>
                      <td className="tabular-nums">{row.ends_at ? formatDateAr(row.ends_at) : "بدون نهاية"}</td>
                      <td>{row.full_access ? <Tone tone="sky">نعم</Tone> : "لا"}</td>
                      <td className="tabular-nums">{formatDateAr(row.updated_at)}</td>
                      <td>
                        <EntitlementActions
                          kind={row.kind}
                          subjectId={row.subject_id}
                          fullAccess={row.full_access === true}
                          stopped={row.status === "stopped"}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/owner/subscriptions" page={page} pages={pageCount(entResult.count ?? entitlements.length, pageSize)} searchParams={sp} />
        </>
      ) : (
        <EmptyState title="مفيش استحقاقات مطابقة" description="لسه ما اتمنحش تفعيل لأي حساب بالفلاتر دي." />
      )}

      <article className="card space-y-2 p-5">
        <h2 className="text-lg font-extrabold text-ink">حالة الفوترة في قاعدة البيانات</h2>
        <p className="text-sm leading-6 text-ink-muted">
          جدولا plans وsubscriptions في القاعدة فيهما حاليًا{" "}
          <strong className="text-ink tabular-nums">{plansDb}</strong> و
          <strong className="text-ink tabular-nums">{subsDb}</strong> صف على الترتيب — يعني مفيش فوترة
          آلية شغالة: الباقات معرفة في الكود، والتحصيل بيتم بالاتفاق على واتساب، والتفعيل يدوي من هنا
          (account_entitlements للمدرس وطالب السنتر، وstudent_profiles.plan لطالب المنصة).
          عشان فوترة كاملة يلزم: بوابة دفع، وجدول اشتراكات يربط الحساب بالباقة وفترة الفوترة وحالة الدفع،
          وwebhooks لتجديد/إلغاء الاستحقاق تلقائيًا، وفواتير وإيصالات. لحد ما ده يتبني، مفيش أرقام إيرادات
          بتتعرض هنا لأنها مش موجودة فعليًا.
        </p>
      </article>
    </main>
  );
}
