import type { Metadata } from "next";
import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import { Meteors, NumberTicker } from "@/components/magic/Magic";
import { adminHasScope, requireAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { revenueAdjustments } from "@/lib/billing-server";
import { revenueOf, type BillingInvoice } from "@/lib/billing";
import { formatDateAr, formatEGP, formatNumber } from "@/lib/utils";
import { countRows, table } from "./_data";
import "./owner-simple.css";

export const metadata: Metadata = { title: "لوحة المالك" };
export const dynamic = "force-dynamic";

/** لوحة مالك سهلة: أهم رقم وإجراء فوري فقط، والتفاصيل في أقسامها. */
export default async function OwnerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdminScope("dashboard.view");
  const params = await searchParams;
  const can = (scope: AdminScope) => adminHasScope(actor, scope);
  const canUsers = can("users.view");
  const canPayments = can("payments.view") || can("payments.manage");
  const canActivate = can("payments.manage");
  const canNotif = can("notifications.manage");
  const canVideo = can("subscriptions.manage");
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  const empty = Promise.resolve({ count: null, error: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const count = (name: string, build?: (q: any) => any, allowed = true) =>
    allowed
      ? countRows(build ? build(table(admin, name).select("id", { count: "exact", head: true })) : table(admin, name).select("id", { count: "exact", head: true }))
      : empty;

  const [teachers, students, pendingInvoices, activeSubs, openTickets, videoPending, videoActive, paidRes, adjustments, recentRes] =
    await Promise.all([
      count("teachers", undefined, canUsers),
      canUsers ? countRows(table(admin, "student_profiles").select("user_id", { count: "exact", head: true })) : empty,
      count("billing_invoices", (q) => q.eq("status", "pending"), canPayments),
      count("billing_subscriptions", (q) => q.eq("status", "active").or(`ends_at.is.null,ends_at.gt.${nowIso}`), canPayments),
      count("support_tickets", (q) => q.in("status", ["open", "in_progress"]), canNotif),
      count("video_orders", (q) => q.eq("status", "pending"), canVideo),
      count("video_addon_subscriptions", (q) => q.eq("status", "active").or(`ends_at.is.null,ends_at.gt.${nowIso}`), canVideo),
      canPayments
        ? table(admin, "billing_invoices").select("status, amount, method").eq("status", "paid").limit(10000).abortSignal(ownerTimeout())
        : Promise.resolve({ data: [] }),
      canPayments ? revenueAdjustments() : Promise.resolve([]),
      canPayments
        ? table(admin, "billing_invoices").select("id, invoice_number, audience, plan_name, amount, method, created_at").eq("status", "paid").order("created_at", { ascending: false }).limit(5).abortSignal(ownerTimeout())
        : Promise.resolve({ data: [] }),
    ]);

  const revenue =
    revenueOf((paidRes.data ?? []) as Pick<BillingInvoice, "status" | "amount" | "method">[]) +
    adjustments.reduce((sum, row) => sum + row.amount, 0);
  const people = (teachers.count ?? 0) + (students.count ?? 0);
  const attention = [
    canActivate && (pendingInvoices.count ?? 0) > 0 ? { href: "/owner/activations", label: "طلبات تفعيل مستنية", value: pendingInvoices.count ?? 0 } : null,
    canNotif && (openTickets.count ?? 0) > 0 ? { href: "/owner/notifications", label: "رسائل دعم مستنية رد", value: openTickets.count ?? 0 } : null,
    canVideo && (videoPending.count ?? 0) > 0 ? { href: "/owner/video", label: "طلبات فيديو مستنية", value: videoPending.count ?? 0 } : null,
  ].filter(Boolean) as { href: string; label: string; value: number }[];

  const actions: { href: string; label: string; icon: DemoIconName; value: React.ReactNode; detail: string; show: boolean }[] = [
    { href: "/owner/activations", label: "التفعيلات", icon: "wallet", show: canActivate, value: pendingInvoices.count === null ? "—" : <NumberTicker value={pendingInvoices.count} />, detail: "طلب معلّق — فعّل طالب أو مدرس" },
    { href: "/owner/revenue", label: "الإيرادات", icon: "chart", show: canPayments, value: formatEGP(revenue), detail: `${formatNumber(activeSubs.count ?? 0)} اشتراك مفعّل` },
    { href: "/owner/users", label: "الأشخاص", icon: "users", show: canUsers, value: <NumberTicker value={people} />, detail: `${formatNumber(teachers.count ?? 0)} مدرس · ${formatNumber(students.count ?? 0)} طالب` },
    { href: "/owner/notifications", label: "الإشعارات", icon: "bell", show: canNotif, value: openTickets.count === null ? "—" : <NumberTicker value={openTickets.count} />, detail: "دعم مفتوح — ابعت إشعار أو إعلان" },
    { href: "/owner/video", label: "الفيديو", icon: "play", show: canVideo, value: videoPending.count === null ? "—" : <NumberTicker value={videoPending.count} />, detail: `${formatNumber(videoActive.count ?? 0)} مدرس مفعّل فيديو` },
  ];
  const recent = (recentRes.data ?? []) as Record<string, unknown>[];

  return (
    <main className="nz-owner-simple">
      {params.denied ? (
        <div className="nz-x-alert warning" role="alert" style={{ marginBottom: "1rem" }}>
          الصفحة دي مش ضمن صلاحياتك، فحوّلناك للوحة المالك.
        </div>
      ) : null}

      <section className="nz-owner-hero nz-magic-spot">
        <Meteors count={6} />
        <h1>أهلاً إسلام 👋</h1>
        <p>كل اللي محتاجه دلوقتي في مكان واحد.</p>
        {canUsers ? (
          <form className="nz-owner-search" action="/owner/users" method="get">
            <input name="q" type="search" placeholder="ابحث باسم طالب أو مدرس أو رقم موبايل…" aria-label="بحث سريع عن شخص" />
            <button type="submit" className="nz-magic-shine">ابحث</button>
          </form>
        ) : null}
      </section>

      <section className="nz-owner-actions" aria-label="أهم إجراءات المالك">
        {actions.filter((a) => a.show).map((action) => (
          <Link key={action.href} href={action.href} className="nz-owner-action nz-magic-spot">
            <span className="ic"><DemoIcon name={action.icon} size={23} /></span>
            <b>{action.label}</b>
            <span className="num">{action.value}</span>
            <small>{action.detail}</small>
            <span className="go">افتح ←</span>
          </Link>
        ))}
      </section>

      <section className="nz-owner-grid">
        <article className="nz-x-card nz-magic-spot">
          <h3><DemoIcon name="bell" size={20} /> محتاجك دلوقتي</h3>
          <div className="nz-owner-list">
            {attention.length ? attention.map((item) => (
              <Link key={item.href} href={item.href}><span>{item.label}</span><b>{formatNumber(item.value)}</b></Link>
            )) : <div><span>كله تمام ✅</span><small>مفيش حاجة مستنية</small></div>}
          </div>
        </article>

        <article className="nz-x-card nz-magic-spot">
          <h3><DemoIcon name="wallet" size={20} /> آخر فلوس دخلت</h3>
          <div className="nz-owner-list">
            {recent.length ? recent.map((invoice) => (
              <div key={String(invoice.id)}>
                <span>{String(invoice.plan_name)}<small> · {invoice.audience === "teacher" ? "مدرس" : "طالب"} · {formatDateAr(String(invoice.created_at))}</small></span>
                <b>{invoice.method === "owner_grant" ? "منح" : formatEGP(Number(invoice.amount || 0))}</b>
              </div>
            )) : <div><span>لسه مفيش مدفوعات</span></div>}
          </div>
          {canPayments ? <Link href="/owner/revenue" className="nz-x-ghost" style={{ marginTop: ".8rem" }}>كل الإيرادات</Link> : null}
        </article>
      </section>
    </main>
  );
}
