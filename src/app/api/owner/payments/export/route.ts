import type { NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { namesFor, PAYMENT_LABELS, paymentQuery, type PaymentRow } from "@/lib/owner-people";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireApiAdminScope("users.export");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح." }, 403);
    return ownerJson({ error: "غير مصرح." }, 403);
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const { data } = await paymentQuery(sp).limit(5000).abortSignal(ownerTimeout());
  const rows = (data ?? []) as PaymentRow[];
  const [teachers, students] = await Promise.all([
    namesFor("teachers", rows.map((r) => r.teacher_id)),
    namesFor("students", rows.map((r) => r.student_id)),
  ]);
  await auditOwnerAction({ action: "payments.export", entityType: "payments", details: { rows: rows.length } });
  return csvResponse(
    "nazemly-payments.csv",
    ["الشهر", "المدرس", "الطالب", "المبلغ", "الحالة", "تاريخ الدفع", "المعرف"],
    rows.map((r) => [r.month, teachers.get(r.teacher_id) ?? r.teacher_id, students.get(r.student_id) ?? r.student_id, r.amount, PAYMENT_LABELS[r.status] ?? r.status, r.paid_at, r.id])
  );
}
