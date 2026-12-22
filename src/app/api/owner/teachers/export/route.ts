import type { NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { SUBSCRIPTION_LABELS, TEACHER_PLAN_LABELS, teacherQuery, type TeacherRow } from "@/lib/owner-people";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireApiAdminScope("users.export");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح." }, 403);
    return ownerJson({ error: "غير مصرح." }, 403);
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const { data } = await teacherQuery(sp).limit(5000).abortSignal(ownerTimeout());
  const rows = (data ?? []) as TeacherRow[];
  await auditOwnerAction({ action: "teachers.export", entityType: "teachers", details: { rows: rows.length } });
  return csvResponse(
    "nazemly-teachers.csv",
    ["الاسم", "المادة", "الهاتف", "الباقة", "حالة الاشتراك", "موقوف", "نهاية التجربة", "تاريخ التسجيل", "المعرف"],
    rows.map((r) => [
      r.name, r.subject, r.phone, TEACHER_PLAN_LABELS[r.plan] ?? r.plan,
      SUBSCRIPTION_LABELS[r.subscription_status] ?? r.subscription_status,
      r.is_suspended ? "نعم" : "لا", r.trial_ends_at, r.created_at, r.id,
    ])
  );
}
