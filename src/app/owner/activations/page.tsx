import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { OWNER_TABS, SectionTabs, Stat } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import { billingPlans } from "@/lib/billing-server";
import { formatDateAr, formatEGP } from "@/lib/utils";
import OwnerActivationsClient, {
  type ActivationPerson,
} from "@/components/billing/OwnerActivationsClient";

export const metadata: Metadata = { title: "التفعيلات" };
export const dynamic = "force-dynamic";

// eslint-disable-next-line
type AnyTable = any;

const TEACHER_PLAN_LABELS: Record<string, string> = {
  starter: "البداية",
  pro: "الاحترافية",
  center: "السنتر والمؤسسات",
};
const STUDENT_PLAN_LABELS: Record<string, string> = {
  free: "المجانية",
  smart: "المذاكرة الذكية",
  camp: "معسكر التفوق",
};

/**
 * قسم «التفعيلات» المنفصل: كل المدرسين والطلاب منظمين، اختيار الشخص
 * والباقة والمدة، وتفعيل يدوي بعد دفع واتساب — بفاتورة وسجل.
 */
export default async function OwnerActivationsPage() {
  await requireAdminScope("payments.manage");
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const [teachersRes, studentsRes, subsRes, pendingRes, recentRes, teacherPlans, studentPlans] =
    await Promise.all([
      (admin.from("teachers") as AnyTable)
        .select("id, name, subject, phone, plan, subscription_status, is_suspended, created_at")
        .order("name")
        .limit(1000)
        .abortSignal(ownerTimeout()),
      (admin.from("student_profiles") as AnyTable)
        .select("user_id, full_name, whatsapp, plan, created_at")
        .order("full_name")
        .limit(1000)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_subscriptions") as AnyTable)
        .select("audience, subject_id, plan_code, status, ends_at, created_at")
        .order("created_at", { ascending: false })
        .limit(2000)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_invoices") as AnyTable)
        .select("audience, subject_id")
        .eq("status", "pending")
        .limit(1000)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_invoices") as AnyTable)
        .select("id, invoice_number, audience, subject_id, plan_name, amount, method, status, period_ends_at, created_at")
        .eq("status", "paid")
        .order("created_at", { ascending: false })
        .limit(20)
        .abortSignal(ownerTimeout()),
      billingPlans("teacher", { includeInactive: true }),
      billingPlans("student", { includeInactive: true }),
    ]);

  type Sub = {
    audience: string;
    subject_id: string;
    plan_code: string;
    status: string;
    ends_at: string | null;
  };
  const latestSub = new Map<string, Sub>();
  for (const sub of (subsRes.data ?? []) as Sub[]) {
    const key = `${sub.audience}:${sub.subject_id}`;
    if (!latestSub.has(key)) latestSub.set(key, sub);
  }
  const pendingCount = new Map<string, number>();
  for (const row of (pendingRes.data ?? []) as { audience: string; subject_id: string }[]) {
    const key = `${row.audience}:${row.subject_id}`;
    pendingCount.set(key, (pendingCount.get(key) ?? 0) + 1);
  }

  const people: ActivationPerson[] = [
    ...((teachersRes.data ?? []) as Record<string, unknown>[]).map((row) => {
      const id = String(row.id);
      const sub = latestSub.get(`teacher:${id}`);
      const subActive = sub?.status === "active" && (!sub.ends_at || sub.ends_at > nowIso);
      const suspended = row.is_suspended === true;
      const status = suspended
        ? ("suspended" as const)
        : subActive || row.subscription_status === "active"
          ? ("active" as const)
          : row.subscription_status === "trial"
            ? ("trial" as const)
            : row.subscription_status === "expired" || sub
              ? ("expired" as const)
              : ("free" as const);
      return {
        id,
        audience: "teacher" as const,
        name: String(row.name ?? "—"),
        phone: row.phone ? String(row.phone) : null,
        detail: row.subject ? String(row.subject) : null,
        status,
        statusLabel: suspended
          ? "موقوف"
          : status === "active"
            ? "مفعّل"
            : status === "trial"
              ? "تجريبي"
              : status === "expired"
                ? "منتهي"
                : "غير مفعّل",
        planLabel: sub
          ? (TEACHER_PLAN_LABELS[sub.plan_code] ?? sub.plan_code)
          : row.plan
            ? (TEACHER_PLAN_LABELS[String(row.plan)] ?? String(row.plan))
            : null,
        endsAt: sub?.ends_at ?? null,
        pendingInvoices: pendingCount.get(`teacher:${id}`) ?? 0,
      };
    }),
    ...((studentsRes.data ?? []) as Record<string, unknown>[]).map((row) => {
      const id = String(row.user_id);
      const sub = latestSub.get(`student:${id}`);
      const subActive = sub?.status === "active" && (!sub.ends_at || sub.ends_at > nowIso);
      const status = subActive
        ? ("active" as const)
        : sub
          ? ("expired" as const)
          : ("free" as const);
      return {
        id,
        audience: "student" as const,
        name: String(row.full_name ?? "—"),
        phone: row.whatsapp ? String(row.whatsapp) : null,
        detail: null,
        status,
        statusLabel: status === "active" ? "مفعّل" : status === "expired" ? "منتهي" : "مجاني",
        planLabel: sub
          ? (STUDENT_PLAN_LABELS[sub.plan_code] ?? sub.plan_code)
          : row.plan
            ? (STUDENT_PLAN_LABELS[String(row.plan)] ?? String(row.plan))
            : null,
        endsAt: sub?.ends_at ?? null,
        pendingInvoices: pendingCount.get(`student:${id}`) ?? 0,
      };
    }),
  ];

  const nameOf = new Map(people.map((person) => [`${person.audience}:${person.id}`, person.name]));
  const recent = (recentRes.data ?? []) as Record<string, unknown>[];

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/activations" items={[...OWNER_TABS.activations]} />
      <OwnerHead
        title="التفعيلات"
        sub="كل المدرسين والطلاب منظمين في مكان واحد — اختار الشخص وفعّل باقته بعد دفع واتساب."
      />
      <section className="nz-x-metrics">
        <Stat label="مدرسون" value={people.filter((p) => p.audience === "teacher").length} />
        <Stat label="طلاب" value={people.filter((p) => p.audience === "student").length} />
        <Stat label="مفعّلين" value={people.filter((p) => p.status === "active").length} />
        <Stat
          label="طلبات معلّقة"
          value={[...pendingCount.values()].reduce((sum, n) => sum + n, 0)}
        />
      </section>

      <OwnerActivationsClient
        people={people}
        plans={[...teacherPlans.plans, ...studentPlans.plans]}
      />

      <section className="nz-x-card nz-x-mb">
        <h3>آخر التفعيلات المدفوعة</h3>
        <p className="text-sm nz-x-muted">
          كل تفعيل بفاتورة وسجل — المنح الإداري الصفري مستبعد من الإيرادات.
        </p>
        {recent.length ? (
          <ul className="divide-y nz-x-divide text-sm">
            {recent.map((invoice) => (
              <li key={String(invoice.id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-semibold nz-x-ink">
                  {nameOf.get(`${invoice.audience}:${invoice.subject_id}`) ?? "حساب"}
                  <span className="nz-x-muted">
                    {" "}
                    · {String(invoice.plan_name)} · {formatEGP(Number(invoice.amount || 0))}
                    {invoice.method === "owner_grant" ? " · منح إداري" : ""}
                  </span>
                </span>
                <span className="nz-x-muted">
                  {String(invoice.invoice_number ?? "")} · {formatDateAr(String(invoice.created_at))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm nz-x-muted">لسه مفيش تفعيلات مدفوعة مسجلة.</p>
        )}
      </section>
    </main>
  );
}
