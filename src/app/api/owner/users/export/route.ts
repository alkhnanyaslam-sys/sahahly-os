import type { NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, csvResponse, ownerJson } from "@/lib/owner-center";
import {
  fetchPeopleForExport,
  parsePeopleFilters,
  PERSON_TYPE_LABELS,
  type PersonRow,
} from "@/lib/owner-people";

export const runtime = "nodejs";

/** تصدير الأشخاص CSV: المحدد (ids=type:id,…) أو نتيجة الفلاتر الحالية. */
export async function GET(request: NextRequest) {
  try {
    await requireApiAdminScope("users.export");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح." }, 403);
    return ownerJson({ error: "غير مصرح." }, 403);
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const ids = (sp.ids ?? "").split(",").filter(Boolean).slice(0, 500);
  let rows: PersonRow[];
  if (ids.length) {
    const wanted = new Set(ids);
    rows = (await fetchPeopleForExport(parsePeopleFilters({ type: "all" }))).filter((r) =>
      wanted.has(r.key)
    );
  } else {
    rows = await fetchPeopleForExport(parsePeopleFilters(sp));
  }
  await auditOwnerAction({
    action: "users.export",
    entityType: "users",
    details: { rows: rows.length, selected: ids.length > 0 },
  });
  return csvResponse(
    "nazemly-users.csv",
    ["الاسم", "النوع", "الهاتف", "تفاصيل", "الحالة", "تاريخ التسجيل", "المعرف"],
    rows.map((r) => [r.name, PERSON_TYPE_LABELS[r.type], r.phone, r.detail, r.statusLabel, r.createdAt, r.id])
  );
}
