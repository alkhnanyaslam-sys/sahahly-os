import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import KpiCard from "@/components/dashboard/KpiCard";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import PaymentRequests, {
  type PaymentRequestRow,
  type PortalAccount,
} from "@/components/dashboard/PaymentRequests";
import PaymentDetailsForm from "@/components/dashboard/PaymentDetailsForm";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { currentMonthKey, formatEGP, formatMonthLabel, toArabicDigits } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";
export const metadata = { title: "المدفوعات والإيصالات" };

const REQUESTS_LIMIT = 100;
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const BUCKET = "payment-proofs";

interface RosterStudent {
  id: string;
  name: string;
  student_code: string;
  is_active: boolean;
  portal_user_id: string | null;
  student_phone: string | null;
  parent_phone: string | null;
}

interface PaymentRow {
  id: string;
  student_id: string;
  month: string;
  amount: number | string;
  status: string;
  requested_at: string | null;
  requested_note: string | null;
  proof_path: string | null;
  proof_uploaded_at: string | null;
  settled_at: string | null;
  decision_note: string | null;
  portal_user_id: string | null;
}

function monthOptions(center: string, back = 6, forward = 6): { value: string; label: string }[] {
  const [year, month] = center.split("-").map(Number);
  const options: { value: string; label: string }[] = [];
  for (let offset = -back; offset <= forward; offset += 1) {
    const date = new Date(Date.UTC(year, month - 1 + offset, 1));
    const value = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    options.push({ value, label: formatMonthLabel(value) });
  }
  return options;
}

/**
 * المدفوعات والإيصالات (الديمو): حالة سداد الشهر، طلبات دفع للطلاب،
 * إثباتات تحويل بمراجعة المدرس، وإيصال قابل للطبع لكل دفعة مسجلة.
 * الكاش في الإيد يفضل متاحًا: التسجيل من قسم الطلاب والإيصال من هنا.
 */
export default async function PaymentsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();
  const month = currentMonthKey();

  const [studentsResult, requestsResult, monthPaymentsResult, teacherResult] = await Promise.all([
    admin
      .from("students")
      .select("id, name, student_code, is_active, portal_user_id, student_phone, parent_phone")
      .eq("teacher_id", auth.teacherId)
      .order("name", { ascending: true })
      .limit(2000),
    admin
      .from("payments")
      .select(
        "id, student_id, month, amount, status, requested_at, requested_note, proof_path, proof_uploaded_at, settled_at, decision_note, portal_user_id"
      )
      .eq("teacher_id", auth.teacherId)
      .not("requested_at", "is", null)
      .order("requested_at", { ascending: false })
      .limit(REQUESTS_LIMIT),
    admin
      .from("payments")
      .select("id, student_id, amount, status")
      .eq("teacher_id", auth.teacherId)
      .eq("month", month),
    admin
      .from("teachers")
      .select("payment_number, payment_wallet")
      .eq("id", auth.teacherId)
      .maybeSingle<{ payment_number: string | null; payment_wallet: string | null }>(),
  ]);

  const students = (studentsResult.data ?? []) as RosterStudent[];
  const studentById = new Map(students.map((student) => [student.id, student]));
  const requests = (requestsResult.data ?? []) as PaymentRow[];
  const monthPayments = (monthPaymentsResult.data ?? []) as {
    id: string;
    student_id: string;
    amount: number | string;
    status: string;
  }[];
  const transfer = {
    number: (teacherResult.data?.payment_number ?? "").trim(),
    wallet: (teacherResult.data?.payment_wallet ?? "").trim(),
  };

  const active = students.filter((student) => student.is_active);
  const paidByStudent = new Map<string, { id: string; amount: number }>();
  const partialByStudent = new Map<string, { id: string; amount: number }>();
  for (const row of monthPayments) {
    const entry = { id: row.id, amount: Number(row.amount ?? 0) };
    if (row.status === "paid") paidByStudent.set(row.student_id, entry);
    else if (row.status === "partial") partialByStudent.set(row.student_id, entry);
  }
  const paidCount = active.filter((student) => paidByStudent.has(student.id)).length;
  const partialCount = active.filter(
    (student) => !paidByStudent.has(student.id) && partialByStudent.has(student.id)
  ).length;
  const unpaid = active.length - paidCount - partialCount;
  const collected = monthPayments
    .filter((row) => row.status === "paid" || row.status === "partial")
    .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);

  // عزل المستأجر: حسابات البوابة المقروءة هي حسابات طلبة المدرس ده فقط.
  const ownPortalIds = new Set(
    students.map((student) => student.portal_user_id).filter((id): id is string => Boolean(id))
  );
  const accountsResult = ownPortalIds.size
    ? await admin
        .from("student_profiles")
        .select("user_id, full_name, whatsapp")
        .in("user_id", [...ownPortalIds])
    : { data: [] as { user_id: string; full_name: string | null; whatsapp: string | null }[] };
  const accounts: PortalAccount[] = (accountsResult.data ?? [])
    .filter((row) => ownPortalIds.has(row.user_id as string))
    .map((row) => ({
      id: row.user_id as string,
      name: (row.full_name as string) ?? "",
      whatsapp: (row.whatsapp as string) ?? "",
    }));
  const accountNameById = new Map(accounts.map((account) => [account.id, account.name]));

  const proofPaths = requests
    .map((row) => row.proof_path)
    .filter((path): path is string => Boolean(path));
  const { data: signedFiles } = proofPaths.length
    ? await admin.storage.from(BUCKET).createSignedUrls(proofPaths, SIGNED_URL_TTL_SECONDS)
    : { data: null };
  const signedByPath = new Map(
    (signedFiles ?? [])
      .filter((file) => Boolean(file.signedUrl))
      .map((file) => [file.path, file.signedUrl as string])
  );

  const rows: PaymentRequestRow[] = requests.map((row) => {
    const student = studentById.get(row.student_id);
    const linkedId = student?.portal_user_id ?? row.portal_user_id;
    return {
      id: row.id,
      studentId: row.student_id,
      studentName: student?.name ?? "طالب محذوف",
      studentCode: student?.student_code ?? "",
      parentPhone: student?.parent_phone ?? null,
      studentPhone: student?.student_phone ?? null,
      month: row.month,
      amount: Number(row.amount ?? 0),
      status: row.status as PaymentRequestRow["status"],
      requestedAt: row.requested_at,
      note: row.requested_note,
      proofUrl: row.proof_path ? signedByPath.get(row.proof_path) ?? null : null,
      decisionNote: row.decision_note,
      proofUploadedAt: row.proof_uploaded_at,
      settledAt: row.settled_at,
      linkedName: linkedId ? accountNameById.get(linkedId) ?? "حساب بوابة" : null,
    };
  });

  const counts = {
    awaiting: rows.filter((row) => !row.settledAt && !row.proofUploadedAt).length,
    review: rows.filter((row) => !row.settledAt && Boolean(row.proofUploadedAt)).length,
    settled: rows.filter((row) => Boolean(row.settledAt)).length,
    total: rows.length,
  };

  const pickerStudents = active.map((student) => ({
    id: student.id,
    name: student.name,
    studentCode: student.student_code,
    linkedName: student.portal_user_id
      ? accountNameById.get(student.portal_user_id) ?? "حساب بوابة"
      : null,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon="wallet"
        title="المدفوعات والإيصالات"
        subtitle={`مدفوعات طلابك وإيصالاتها — حالة سداد ${formatMonthLabel(month)} وطلبات الدفع وإثباتات التحويل.`}
        actions={
          <Link href="/dashboard/students" className="nz-btn nz-violet nz-sm">
            <DemoIcon name="plus" size={15} aria-hidden="true" /> تسجيل دفعة
          </Link>
        }
      />

      <section aria-label="مؤشرات سداد الشهر" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon="badgeCheck" tone="teal" label="مدفوع بالكامل" value={toArabicDigits(paidCount)} caption={`من ${toArabicDigits(active.length)} طالب نشط`} state={paidCount === active.length && active.length > 0 ? "ok" : "quiet"} stateLabel={paidCount === active.length && active.length > 0 ? "الشهر اكتمل" : undefined} />
        <KpiCard icon="clock" tone="amber" label="مدفوع جزئي" value={toArabicDigits(partialCount)} caption="دفعوا جزءًا ولسه عليهم باقي" />
        <KpiCard icon="alert" tone="danger" label="متأخر" value={toArabicDigits(Math.max(0, unpaid))} caption="لسه ما سجّلوش أي دفعة الشهر ده" state={unpaid > 0 ? "wait" : "ok"} stateLabel={unpaid > 0 ? "محتاجين متابعة" : "مفيش متأخرين"} />
        <KpiCard icon="wallet" tone="violet" label="المحصّل الشهر ده" value={formatEGP(collected)} caption="مسجّل فعليًا في حسابك" />
      </section>

      <PaymentRequests
        students={pickerStudents}
        defaultMonth={month}
        monthOptions={monthOptions(month)}
        accounts={accounts}
        rows={rows}
        counts={counts}
        summary={{ month, paid: paidCount, partial: partialCount, unpaid: Math.max(0, unpaid), total: collected }}
        transfer={transfer}
      />

      <SectionCard
        title="طلبة الشهر وإيصالاتهم"
        subtitle="حالة سداد كل طالب نشط في الشهر الحالي، والإيصال القابل للطبع لكل دفعة"
        icon="wallet"
        tone="violet"
        action={
          <Link href="/dashboard/students" className="nz-mini-btn min-h-11">
            سجّل دفعة كاش من قسم الطلاب
            <DemoIcon name="arrow" size={15} aria-hidden="true" />
          </Link>
        }
        bodyClassName="p-4 sm:p-5"
      >
        {active.length ? (
          <div className="nz-tbl-wrap">
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">الكود</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">المبلغ</th>
                  <th scope="col">الإيصال</th>
                </tr>
              </thead>
              <tbody>
                {active.map((student) => {
                  const paid = paidByStudent.get(student.id);
                  const part = partialByStudent.get(student.id);
                  const receipt = paid ?? part;
                  return (
                    <tr key={student.id}>
                      <td><span className="flex items-center gap-2.5 font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]"><AvatarInitials name={student.name} tone="violet" />{student.name}</span></td>
                      <td className="text-[light-dark(#5d6d8c,#a9b8d2)]" dir="ltr">{student.student_code}</td>
                      <td>
                        {paid ? (
                          <StatusPill tone="success">مدفوع</StatusPill>
                        ) : part ? (
                          <StatusPill tone="amber">مدفوع جزئي</StatusPill>
                        ) : (
                          <StatusPill tone="danger">متأخر</StatusPill>
                        )}
                      </td>
                      <td className="text-[light-dark(#0a1e46,#f2f6ff)]">{receipt ? formatEGP(receipt.amount) : "—"}</td>
                      <td>
                        {receipt ? (
                          <Link href={`/dashboard/payments/${receipt.id}/receipt`} className="nz-mini-btn min-h-11">
                            <DemoIcon name="doc" size={14} aria-hidden="true" />
                            الإيصال
                          </Link>
                        ) : (
                          <span className="text-[light-dark(#5d6d8c,#a9b8d2)]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="wallet" tone="violet" title="مفيش طلبة نشطين على حسابك لسه" body="أول ما تضيف طلاب وتفعّلهم، حالة سدادهم وإيصالاتهم تظهر هنا." />
        )}
      </SectionCard>

      <PaymentDetailsForm paymentNumber={transfer.number} paymentWallet={transfer.wallet} />
    </div>
  );
}
