import type { NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { namesFor, table } from "@/lib/owner-people";
import { entitlementState, type EntitlementRow } from "@/lib/entitlements";

export const runtime = "nodejs";

/** تصدير الاستحقاقات (account_entitlements) CSV مع فلترة النوع والحالة. */
export async function GET(request: NextRequest) {
  try {
    await requireApiAdminScope("users.export");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح." }, 403);
    return ownerJson({ error: "غير مصرح." }, 403);
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  let q = table("account_entitlements").select("id, kind, subject_id, status, ends_at, note, updated_at, full_access, granted_by");
  if (sp.kind === "teacher" || sp.kind === "student") q = q.eq("kind", sp.kind);
  if (sp.state === "stopped") q = q.eq("status", "stopped");
  if (sp.state === "active") q = q.eq("status", "active").or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`);
  if (sp.state === "expired") q = q.eq("status", "active").lt("ends_at", new Date().toISOString());
  const { data } = await q.order("updated_at", { ascending: false }).limit(5000).abortSignal(ownerTimeout());
  const rows = (data ?? []) as EntitlementRow[];
  const [teachers, students] = await Promise.all([
    namesFor("teachers", rows.filter((r) => r.kind === "teacher").map((r) => r.subject_id)),
    namesFor("students", rows.filter((r) => r.kind === "student").map((r) => r.subject_id)),
  ]);
  await auditOwnerAction({ action: "entitlements.export", entityType: "account_entitlements", details: { rows: rows.length } });
  return csvResponse(
    "nazemly-entitlements.csv",
    ["الحساب", "النوع", "الحالة", "ينتهي في", "وصول كامل", "منحه", "آخر تحديث", "المعرف"],
    rows.map((r) => [
      (r.kind === "teacher" ? teachers : students).get(r.subject_id) ?? r.subject_id,
      r.kind === "teacher" ? "مدرس" : "طالب سنتر",
      entitlementState(r).label, r.ends_at, r.full_access ? "نعم" : "لا", r.granted_by ?? null, r.updated_at, r.subject_id,
    ])
  );
}
