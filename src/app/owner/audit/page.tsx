import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { anyTable, cleanParam, likePattern, resolvePeriod, statusTone } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Tone, SectionTabs } from "@/components/owner/ui";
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
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/audit" items={[{ href: "/owner/audit", label: "سجل النشاط" }, { href: "/owner/security", label: "الأمان" }]} />
      <PageHead
        title="سجل النشاط"
        description="كل إجراء إداري متسجل في admin_audit_log: مين عمل إيه وإمتى ونتيجته. سجل دخول المالك نفسه موجود في صفحة الأمان."
      >
        <Link className="btn btn-secondary" href="/owner/security">الأمان وسجل الدخول</Link>
        <ExportButton url={`/api/owner/audit?${exportParams.toString()}`} fallbackName="owner-audit.csv" />
      </PageHead>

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

      {rows.length === 0 && !error ? (
        <EmptyState title="مفيش أحداث مطابقة" description="جرّب توسّع الفلاتر أو امسحها." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-clean min-w-[860px]">
            <thead>
              <tr>
                <th scope="col">الوقت</th>
                <th scope="col">الإجراء</th>
                <th scope="col">الكيان</th>
                <th scope="col">النتيجة</th>
                <th scope="col">التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)}>
                  <td className="whitespace-nowrap">{row.created_at ? formatDateTimeAr(String(row.created_at)) : "—"}</td>
                  <td dir="ltr" className="text-left font-mono text-xs">{String(row.action ?? "—")}</td>
                  <td>
                    <span dir="ltr" className="font-mono text-xs">{String(row.entity_type ?? "—")}</span>
                    {row.entity_id ? (
                      <span dir="ltr" className="block max-w-48 truncate font-mono text-[11px] text-ink-muted" title={String(row.entity_id)}>
                        {String(row.entity_id)}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {row.outcome ? (
                      <Tone tone={statusTone(String(row.outcome))}>{OUTCOME_LABELS[String(row.outcome)] ?? String(row.outcome)}</Tone>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="max-w-md">
                    {row.details && Object.keys(row.details as Record<string, unknown>).length > 0 ? (
                      <details>
                        <summary className="cursor-pointer text-xs font-bold text-brand-deep dark:text-blue-300">عرض التفاصيل</summary>
                        <pre dir="ltr" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-muted p-2 text-left font-mono text-[11px] text-ink-soft">
                          {JSON.stringify(row.details, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/owner/audit" page={page} pages={pageCount(count, pageSize)} searchParams={params} />
    </main>
  );
}
