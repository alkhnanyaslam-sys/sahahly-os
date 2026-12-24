import { ArrowLeft, BadgeCheck, CircleAlert, Clock3, Wallet } from "lucide-react";
import KpiCard from "@/components/dashboard/KpiCard";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";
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
    <div className="space-y-5">
      <PageHeader
        icon={Wallet}
        tone="violet"
        title="المدفوعات"
        subtitle={`حالة سداد ${formatMonthLabel(month)} — بتسجّل الدفعة من صفحة الطلاب بعد ما تستلم الكاش.`}
      />

      <section aria-label="مؤشرات سداد الشهر" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={BadgeCheck} tone="teal" label="مدفوع بالكامل" value={toArabicDigits(paidCount)} caption={`من ${toArabicDigits(active.length)} طالب نشط`} state={paidCount === active.length && active.length > 0 ? "ok" : "quiet"} stateLabel={paidCount === active.length && active.length > 0 ? "الشهر اكتمل" : undefined} />
        <KpiCard icon={Clock3} tone="amber" label="مدفوع جزئي" value={toArabicDigits(partialCount)} caption="دفعوا جزءًا ولسه عليهم باقي" />
        <KpiCard icon={CircleAlert} tone="danger" label="متأخر" value={toArabicDigits(Math.max(0, unpaid))} caption="لسه ما سجّلوش أي دفعة الشهر ده" state={unpaid > 0 ? "wait" : "ok"} stateLabel={unpaid > 0 ? "محتاجين متابعة" : "مفيش متأخرين"} />
        <KpiCard icon={Wallet} tone="violet" label="المحصّل الشهر ده" value={formatEGP(collected)} caption="كاش مستلم ومسجّل فعليًا" />
      </section>

      <SectionCard
        title="طلبة الشهر"
        subtitle="حالة سداد كل طالب نشط في الشهر الحالي"
        icon={Wallet}
        tone="violet"
        action={
          <Link href="/dashboard/students" className="link-quiet min-h-11">
            سجّل دفعة من صفحة الطلاب
            <ArrowLeft size={15} aria-hidden="true" />
          </Link>
        }
        bodyClassName="p-4 sm:p-5"
      >
        <p className="alert-info text-xs leading-6">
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
                      <td><span className="flex items-center gap-2.5 font-extrabold text-ink"><AvatarInitials name={student.name} tone="violet" />{student.name}</span></td>
                      <td className="text-ink-muted" dir="ltr">
                        {student.student_code}
                      </td>
                      <td>
                        {paid !== undefined ? (
                          <StatusPill tone="success">مدفوع</StatusPill>
                        ) : part !== undefined ? (
                          <StatusPill tone="amber">مدفوع جزئي</StatusPill>
                        ) : (
                          <StatusPill tone="danger">متأخر</StatusPill>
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
          <EmptyState icon={Wallet} tone="violet" title="مفيش طلبة نشطين على حسابك لسه" body="أول ما تضيف طلاب وتفعّلهم، حالة سدادهم تظهر هنا." />
        )}
      </SectionCard>
    </div>
  );
}
