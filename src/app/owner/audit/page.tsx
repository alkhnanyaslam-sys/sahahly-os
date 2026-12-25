import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { anyTable, cleanParam, likePattern, resolvePeriod, statusTone } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import {EmptyState, Field, FilterForm, Pagination, Tone, SectionTabs } from "@/components/owner/ui";
import { OwnerCard, OwnerHead, OwnerRows } from "../_demo";
import { FileText } from "lucide-react";
import { ExportButton } from "@/components/owner/ops-client";

export const metadata: Metadata = { title: "سجل النشاط" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

const OUTCOME_LABELS: Record<string, string> = {
  success: "نجح",
  failure: "فشل",
  blocked: "اتحظر",
};

export default async function OwnerAuditPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdminScope("audit.view");
  const params = await searchParams;
  const action = cleanParam(params.action);
  const entity = cleanParam(params.entity);
  const outcome = cleanParam(params.outcome, 20);
  const q = cleanParam(params.q).replace(/[,()]/g, "");
  const period = resolvePeriod({ ...params, period: params.period ?? "all" });
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(params as Record<string, string>));

  const admin = createAdminClient();
  let query = anyTable(admin, "admin_audit_log").select(
    "id, action, entity_type, entity_id, outcome, details, created_at",
    { count: "exact" }
  );
  if (action) query = query.ilike("action", likePattern(action));
  if (entity) query = query.ilike("entity_type", likePattern(entity));
  if (outcome) query = query.eq("outcome", outcome);
  if (q) query = query.or(`action.ilike.${likePattern(q)},entity_id.ilike.${likePattern(q)}`);
  if (period.fromIso) query = query.gte("created_at", period.fromIso);
  if (period.toIso) query = query.lte("created_at", period.toIso);

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to)
    .abortSignal(ownerTimeout(8000));
  const rows = (data ?? []) as Record<string, unknown>[];

  const exportParams = new URLSearchParams();
  if (action) exportParams.set("action", action);
  if (entity) exportParams.set("entity", entity);
  if (outcome) exportParams.set("outcome", outcome);
  if (q) exportParams.set("q", q);
  if (params.from) exportParams.set("from", params.from);
  if (params.to) exportParams.set("to", params.to);
  if (!params.from && !params.to && params.period) exportParams.set("period", params.period);

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/audit" items={[{ href: "/owner/audit", label: "سجل النشاط" }, { href: "/owner/security", label: "الأمان" }]} />
      <OwnerHead
        title="سجل النشاط والأمان"
        sub="كل إجراء في لوحة المالك بيتسجل هنا — مين عمل إيه وإمتى ونتيجته."
      extra={<>
        <Link className="nz-x-ghost" href="/owner/security">الأمان وسجل الدخول</Link>
        <ExportButton url={`/api/owner/audit?${exportParams.toString()}`} fallbackName="owner-audit.csv" />
      </>} />

      <FilterForm action="/owner/audit">
        <Field label="بحث (إجراء أو معرّف كيان)">
          <input className="input" name="q" defaultValue={q} />
        </Field>
        <Field label="الإجراء">
          <input className="input" name="action" defaultValue={action} placeholder="مثال: owner.settings" dir="ltr" />
        </Field>
        <Field label="نوع الكيان">
          <input className="input" name="entity" defaultValue={entity} placeholder="مثال: assessment" dir="ltr" />
        </Field>
        <Field label="النتيجة">
          <select className="input" name="outcome" defaultValue={outcome}>
            <option value="">الكل</option>
            {Object.entries(OUTCOME_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="من تاريخ">
          <input className="input" type="date" name="from" defaultValue={params.from ?? ""} />
        </Field>
        <Field label="إلى تاريخ">
          <input className="input" type="date" name="to" defaultValue={params.to ?? ""} />
        </Field>
      </FilterForm>

      {error ? <div className="alert alert-error" role="alert">مقدرناش نقرا سجل النشاط دلوقتي.</div> : null}
      <p className="text-sm text-ink-muted">إجمالي المطابق للفلاتر: {formatNumber(count ?? 0)}</p>

      <OwnerCard>
        <OwnerRows
          emptyText="مفيش نشاط مسجل لسه — أو مفيش أحداث مطابقة للفلاتر."
          rows={rows.map((row) => ({
            key: String(row.id),
            icon: FileText,
            iconBg: "var(--x-blue-soft)",
            iconColor: "var(--x-blue)",
            title: String(row.action ?? "—"),
            meta: `${String(row.entity_type ?? "—")}${row.entity_id ? ` • ${String(row.entity_id)}` : ""} • ${row.created_at ? formatDateTimeAr(String(row.created_at)) : "—"}`,
            status: row.outcome ? (OUTCOME_LABELS[String(row.outcome)] ?? String(row.outcome)) : undefined,
            actions: row.details && Object.keys(row.details as Record<string, unknown>).length > 0 ? (
              <details>
                <summary className="nz-x-ghost" style={{ cursor: "pointer" }}>عرض التفاصيل</summary>
                <pre dir="ltr" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-muted p-2 text-left font-mono text-[11px] text-ink-soft">
                  {JSON.stringify(row.details, null, 2)}
                </pre>
              </details>
            ) : undefined,
          }))}
        />
      </OwnerCard>
      <Pagination basePath="/owner/audit" page={page} pages={pageCount(count, pageSize)} searchParams={params} />
    </main>
  );
}
