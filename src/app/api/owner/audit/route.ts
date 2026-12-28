import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApi, likePattern, resolvePeriod } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** تصدير سجل النشاط CSV بنفس فلاتر الصفحة (حد أقصى 5000 صف). */
export async function GET(request: Request) {
  const denied = await guardOwnerApi(request, "audit.view");
  if (denied) return denied;

  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const action = cleanParam(params.action);
  const entity = cleanParam(params.entity);
  const outcome = cleanParam(params.outcome, 20);
  const q = cleanParam(params.q).replace(/[,()"]/g, "");
  const period = resolvePeriod({ ...params, period: params.period ?? "all" });

  const admin = createAdminClient();
  let query = anyTable(admin, "admin_audit_log").select(
    "id, action, entity_type, entity_id, outcome, details, created_at"
  );
  if (action) query = query.ilike("action", likePattern(action));
  if (entity) query = query.ilike("entity_type", likePattern(entity));
  if (outcome) query = query.eq("outcome", outcome);
  if (q) query = query.or(`action.ilike.${likePattern(q)},entity_id.ilike.${likePattern(q)}`);
  if (period.fromIso) query = query.gte("created_at", period.fromIso);
  if (period.toIso) query = query.lte("created_at", period.toIso);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(5000)
    .abortSignal(ownerTimeout(10000));
  if (error) return ownerJson({ error: "مقدرناش نقرا سجل النشاط." }, 500);

  const rows = ((data ?? []) as Record<string, unknown>[]).map((row) => [
    String(row.created_at ?? ""),
    String(row.action ?? ""),
    String(row.entity_type ?? ""),
    String(row.entity_id ?? ""),
    String(row.outcome ?? ""),
    row.details ? JSON.stringify(row.details) : "",
  ]);

  await auditOwnerAction({
    action: "owner.audit.export",
    entityType: "admin_audit_log",
    details: { rows: rows.length, action: action || null, entity: entity || null, outcome: outcome || null },
  });

  return csvResponse(
    "owner-audit.csv",
    ["التاريخ", "الإجراء", "نوع الكيان", "معرّف الكيان", "النتيجة", "التفاصيل"],
    rows
  );
}
