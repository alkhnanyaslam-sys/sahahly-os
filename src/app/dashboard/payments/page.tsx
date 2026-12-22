import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { currentMonthKey, formatEGP, formatMonthLabel } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";


export const dynamic = "force-dynamic";

interface RosterStudent {
  id: string;
  name: string;
  student_code: string;
  is_active: boolean;
}

interface MonthPayment {
  student_id: string;
  amount: number | string;
  status: string;
}

/**
 * مدفوعات الشهر: الاشتراك بيتحصّل كاش في الإيد، والمدرس بيسجّل الدفعة بنفسه.
 * الصفحة دي بتعرض حالة السداد بس، مفيش طلب دفع ولا رقم تحويل ولا رفع إثبات.
 */
export default async function PaymentsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const month = currentMonthKey();
  const [studentsResult, monthPaymentsResult] = await Promise.all([
    admin
      .from("students")
      .select("id, name, student_code, is_active")
      .eq("teacher_id", auth.teacherId)
      .order("name", { ascending: true })
      .limit(2000),
    admin
      .from("payments")
      .select("student_id, amount, status")
      .eq("teacher_id", auth.teacherId)
      .eq("month", month),
  ]);

  const students = (studentsResult.data ?? []) as RosterStudent[];
  const monthPayments = (monthPaymentsResult.data ?? []) as MonthPayment[];

  const paidByStudent = new Map<string, number>();
  const partialByStudent = new Map<string, number>();
  for (const row of monthPayments) {
    const amount = Number(row.amount ?? 0);
    if (row.status === "paid") paidByStudent.set(row.student_id, amount);
    else if (row.status === "partial") partialByStudent.set(row.student_id, amount);
  }

  const active = students.filter((student) => student.is_active);
  const paidCount = active.filter((student) => paidByStudent.has(student.id)).length;
  const partialCount = active.filter(
    (student) => !paidByStudent.has(student.id) && partialByStudent.has(student.id)
  ).length;
  const unpaid = active.length - paidCount - partialCount;
  const collected = monthPayments
    .filter((row) => row.status === "paid" || row.status === "partial")
    .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="المدفوعات"
        subtitle={`حالة سداد ${formatMonthLabel(month)} — بتسجّل الدفعة من صفحة الطلاب بعد ما تستلم الكاش.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card px-4 py-4">
          <p className="text-xs font-semibold text-ink-muted">مدفوع</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{paidCount}</p>
        </div>
        <div className="card px-4 py-4">
          <p className="text-xs font-semibold text-ink-muted">مدفوع جزئي</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{partialCount}</p>
        </div>
        <div className="card px-4 py-4">
          <p className="text-xs font-semibold text-ink-muted">متأخر</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{Math.max(0, unpaid)}</p>
        </div>
        <div className="card px-4 py-4">
          <p className="text-xs font-semibold text-ink-muted">المحصّل الشهر ده</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{formatEGP(collected)}</p>
        </div>
      </div>

      <section className="card px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">طلبة الشهر</h2>
          <Link href="/dashboard/students" className="text-sm font-semibold text-sky-700 hover:underline">
            سجّل دفعة من صفحة الطلاب
          </Link>
        </div>

        <p className="alert-info mt-2 text-xs leading-6">
          التحصيل كاش في الإيد. بعد ما تستلم الفلوس، سجّلها للطالب في الشهر ده، والسجل بيظهر هنا وفي
          التقارير. مفيش رقم تحويل ولا رفع إثبات على المنصة.
        </p>

        {active.length ? (
          <div className="table-wrap mt-4">
            <table className="table-clean tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">الكود</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {active.map((student) => {
                  const paid = paidByStudent.get(student.id);
                  const part = partialByStudent.get(student.id);
                  return (
                    <tr key={student.id}>
                      <td className="font-semibold text-ink">{student.name}</td>
                      <td className="text-ink-muted" dir="ltr">
                        {student.student_code}
                      </td>
                      <td>
                        {paid !== undefined ? (
                          <span className="badge-success">مدفوع</span>
                        ) : part !== undefined ? (
                          <span className="badge-warning">مدفوع جزئي</span>
                        ) : (
                          <span className="badge-danger">متأخر</span>
                        )}
                      </td>
                      <td className="text-ink">
                        {paid !== undefined ? formatEGP(paid) : part !== undefined ? formatEGP(part) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state mt-4"><p className="text-sm font-semibold">مفيش طلبة نشطين على حسابك لسه.</p></div>
        )}
      </section>
    </div>
  );
}
