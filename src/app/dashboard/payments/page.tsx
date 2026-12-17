import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { currentMonthKey, formatMonthLabel } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import PaymentRequests, {
  type PaymentRequestRow,
  type PortalAccount,
} from "@/components/dashboard/PaymentRequests";

export const dynamic = "force-dynamic";

const REQUESTS_LIMIT = 100;
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const BUCKET = "payment-proofs";

interface PaymentRow {
  id: string;
  student_id: string;
  month: string;
  amount: number | string;
  status: string;
  requested_at: string | null;
  requested_note: string | null;
  proof_path: string | null;
  proof_mime: string | null;
  proof_size: number | null;
  proof_uploaded_at: string | null;
  settled_at: string | null;
  portal_user_id: string | null;
}

interface RosterStudent {
  id: string;
  name: string;
  student_code: string;
  is_active: boolean;
  portal_user_id: string | null;
  student_phone: string | null;
  parent_phone: string | null;
}

/** شهور بالعربي حول الشهر الحالي، بدل حقل الشهر الإنجليزي الافتراضي. */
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

export default async function PaymentsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const [studentsResult, requestsResult, accountsResult] = await Promise.all([
    admin
      .from("students")
      .select("id, name, student_code, is_active, portal_user_id, student_phone, parent_phone")
      .eq("teacher_id", auth.teacherId)
      .order("name", { ascending: true })
      .limit(2000),
    admin
      .from("payments")
      .select(
        "id, student_id, month, amount, status, requested_at, requested_note, proof_path, proof_mime, proof_size, proof_uploaded_at, settled_at, portal_user_id"
      )
      .eq("teacher_id", auth.teacherId)
      .not("requested_at", "is", null)
      .order("requested_at", { ascending: false })
      .limit(REQUESTS_LIMIT),
    admin
      .from("student_profiles")
      .select("user_id, full_name, whatsapp")
      .order("full_name", { ascending: true })
      .limit(500),
  ]);

  const students = (studentsResult.data ?? []) as RosterStudent[];

  const { data: teacher } = await admin
    .from("teachers")
    .select("payment_number, payment_wallet")
    .eq("id", auth.teacherId)
    .maybeSingle<{ payment_number: string | null; payment_wallet: string | null }>();
  const transfer = {
    number: (teacher?.payment_number ?? "").trim(),
    wallet: (teacher?.payment_wallet ?? "").trim(),
  };
  const studentById = new Map(students.map((student) => [student.id, student]));
  const requests = (requestsResult.data ?? []) as PaymentRow[];

  const accounts: PortalAccount[] = (accountsResult.data ?? []).map((row) => ({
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

  const pickerStudents = students
    .filter((student) => student.is_active)
    .map((student) => ({
      id: student.id,
      name: student.name,
      studentCode: student.student_code,
      linkedName: student.portal_user_id
        ? accountNameById.get(student.portal_user_id) ?? "حساب بوابة"
        : null,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="المدفوعات"
        subtitle="اطلب المبلغ، والطالب يحوّل لك مباشرة ويرفع إثبات التحويل، وأنت تأكد الاستلام. مفيش بوابة دفع ولا بيانات كارت."
      />
      <PaymentRequests
        students={pickerStudents}
        defaultMonth={currentMonthKey()}
        monthOptions={monthOptions(currentMonthKey())}
        accounts={accounts}
        rows={rows}
        counts={counts}
        transfer={transfer}
      />
    </div>
  );
}
