import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import {PageHead, Stat, SectionTabs } from "@/components/owner/ui";
import { billingPlans, paymentDetails } from "@/lib/billing-server";
import { revenueOf, type BillingInvoice, type BillingSubscription } from "@/lib/billing";
import { formatDateAr, formatEGP } from "@/lib/utils";
import OwnerBillingClient, {
  type GrantAccount,
  type OwnerInvoice,
  type OwnerSubscription,
} from "@/components/billing/OwnerBillingClient";

export const metadata: Metadata = { title: "الفوترة وتفعيل واتساب" };
export const dynamic = "force-dynamic";

// eslint-disable-next-line
type AnyTable = any;

const INVOICE_COLUMNS =
  "id, invoice_number, subscription_id, audience, subject_id, plan_id, plan_code, plan_name, duration_days, amount, currency, status, method, payer_reference, transfer_reference, note, proof_path, proof_mime, proof_uploaded_at, period_starts_at, period_ends_at, reviewed_by, reviewed_at, review_note, created_at";
const SUB_COLUMNS =
  "id, audience, subject_id, plan_id, plan_code, status, starts_at, ends_at, source, note, created_at, updated_at";

async function names(
  admin: ReturnType<typeof createAdminClient>,
  audience: "teacher" | "student",
  ids: string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const source = audience === "teacher" ? "teachers" : "student_profiles";
  const idColumn = audience === "teacher" ? "id" : "user_id";
  const nameColumn = audience === "teacher" ? "name" : "full_name";
  const { data } = await (admin.from(source) as AnyTable)
    .select(`${idColumn}, ${nameColumn}`)
    .in(idColumn, unique)
    .abortSignal(ownerTimeout());
  return new Map(
    ((data ?? []) as Record<string, string>[]).map((row) => [row[idColumn], row[nameColumn]])
  );
}

export default async function OwnerBillingPage() {
  await requireAdminScope("payments.manage");
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const [pendingRes, recentRes, subsRes, paidRes, eventsRes, teacherPlans, studentPlans, details, teachersRes, studentsRes] =
    await Promise.all([
      (admin.from("billing_invoices") as AnyTable)
        .select(INVOICE_COLUMNS)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(100)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_invoices") as AnyTable)
        .select(INVOICE_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(50)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_subscriptions") as AnyTable)
        .select(SUB_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(100)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_invoices") as AnyTable)
        .select("status, amount, method")
        .eq("status", "paid")
        .limit(5000)
        .abortSignal(ownerTimeout()),
      (admin.from("billing_events") as AnyTable)
        .select("id, actor, action, audience, details, created_at")
        .order("created_at", { ascending: false })
        .limit(30)
        .abortSignal(ownerTimeout()),
      billingPlans("teacher", { includeInactive: true }),
      billingPlans("student", { includeInactive: true }),
      paymentDetails(),
      (admin.from("teachers") as AnyTable)
        .select("id, name").order("name").limit(500).abortSignal(ownerTimeout()),
      (admin.from("student_profiles") as AnyTable)
        .select("user_id, full_name").order("full_name").limit(500).abortSignal(ownerTimeout()),
    ]);

  const pending = (pendingRes.data ?? []) as BillingInvoice[];
  const recent = (recentRes.data ?? []) as BillingInvoice[];
  const subscriptions = (subsRes.data ?? []) as BillingSubscription[];
  const paid = (paidRes.data ?? []) as Pick<BillingInvoice, "status" | "amount" | "method">[];
  const tablesReady = !pendingRes.error && !subsRes.error;
  const events = (eventsRes.data ?? []) as {
    id: string;
    actor: string;
    action: string;
    audience: string | null;
    details: Record<string, unknown> | null;
    created_at: string;
  }[];
  const EVENT_LABELS: Record<string, string> = {
    "invoice.requested": "طلب تفعيل اتسجل",
    "invoice.approved": "اعتماد وتفعيل",
    "invoice.rejected": "رفض طلب",
    "invoice.cancelled_by_user": "إلغاء طلب من المستخدم",
    "subscription.granted": "منح إداري",
    "subscription.cancelled": "إلغاء اشتراك",
  };

  const allSubjectIds = [...pending, ...recent, ...subscriptions];
  const [teacherNames, studentNames] = await Promise.all([
    names(admin, "teacher", allSubjectIds.filter((r) => r.audience === "teacher").map((r) => r.subject_id)),
    names(admin, "student", allSubjectIds.filter((r) => r.audience === "student").map((r) => r.subject_id)),
  ]);
  const nameOf = (audience: string, subjectId: string) =>
    (audience === "teacher" ? teacherNames : studentNames).get(subjectId) ?? subjectId;

  const withProof = async (invoice: BillingInvoice): Promise<OwnerInvoice> => {
    let proofUrl: string | null = null;
    if (invoice.proof_path) {
      const { data } = await admin.storage
        .from("payment-proofs")
        .createSignedUrl(invoice.proof_path, 3600);
      proofUrl = data?.signedUrl ?? null;
    }
    return { ...invoice, subject_name: nameOf(invoice.audience, invoice.subject_id), proof_url: proofUrl };
  };

  const [pendingView, recentView] = await Promise.all([
    Promise.all(pending.map(withProof)),
    Promise.all(recent.map(withProof)),
  ]);
  const subsView: OwnerSubscription[] = subscriptions.map((sub) => ({
    ...sub,
    subject_name: nameOf(sub.audience, sub.subject_id),
  }));
  const accounts: GrantAccount[] = [
    ...((teachersRes.data ?? []) as { id: string; name: string }[]).map((t) => ({
      id: t.id, audience: "teacher" as const, name: t.name,
    })),
    ...((studentsRes.data ?? []) as { user_id: string; full_name: string }[]).map((s) => ({
      id: s.user_id, audience: "student" as const, name: s.full_name,
    })),
  ];
  const activeSubs = subscriptions.filter(
    (sub) => sub.status === "active" && (!sub.ends_at || sub.ends_at > nowIso)
  ).length;

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/billing" items={[{ href: "/owner/billing", label: "تفعيل واتساب" }, { href: "/owner/payments", label: "المدفوعات" }, { href: "/owner/accounts", label: "الحسابات والتفعيل" }]} />
      <PageHead
        title="الفوترة وتفعيل واتساب"
        description="كل التفعيلات عن طريق واتساب المنصة: الطلب بيتسجل هنا، والدفع اليدوي بيتسجل بس لما تأكد استلامه وتعتمد. مفيش بوابة دفع ومفيش إيراد وهمي."
      >
        <Link href="/owner/subscriptions" className="btn btn-secondary">الاشتراكات والخطط</Link>
        <Link href="/owner/payments" className="btn btn-ghost">تحصيلات المدرسين</Link>
      </PageHead>

      {!tablesReady ? (
        <p className="alert-warning px-4 py-3 text-sm font-semibold">
          جداول الفوترة (billing_*) لسه ما اتطبقتش على قاعدة البيانات — طبّق ترحيل
          052_billing.sql وبعدين حدّث الصفحة. الخطط المعروضة تحت من أسعار الكود الحالية.
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="طلبات بانتظار الاعتماد" value={pending.length} />
        <Stat label="اشتراكات نشطة" value={activeSubs} />
        <Stat
          label="إيراد مؤكد الاستلام"
          value={formatEGP(revenueOf(paid))}
          detail="فواتير مدفوعة معتمدة بس، منح الإدارة مستبعد"
        />
        <Stat label="فواتير مدفوعة" value={paid.filter((p) => p.method !== "owner_grant").length} />
      </section>

      <OwnerBillingClient
        pending={pendingView}
        recentInvoices={recentView}
        subscriptions={subsView}
        plans={[...teacherPlans.plans, ...studentPlans.plans]}
        paymentDetails={details}
        accounts={accounts}
      />

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">سجل الطلبات والتفعيلات (آخر 30)</h2>
        <p className="text-sm text-ink-muted">
          كل طلب واعتماد ورفض ومنح وإلغاء بيتسجل هنا وفي سجل تدقيق المالك.
        </p>
        {events.length ? (
          <ul className="divide-y divide-line text-sm">
            {events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-semibold text-ink">
                  {EVENT_LABELS[event.action] ?? event.action}
                  {event.details?.invoice_number ? (
                    <span className="tabular-nums text-ink-muted"> · {String(event.details.invoice_number)}</span>
                  ) : null}
                  {event.audience ? (
                    <span className="text-ink-muted"> · {event.audience === "teacher" ? "مدرس" : "طالب"}</span>
                  ) : null}
                </span>
                <span className="text-ink-muted">{formatDateAr(event.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">لسه مفيش أحداث فوترة مسجلة.</p>
        )}
      </section>
    </main>
  );
}
