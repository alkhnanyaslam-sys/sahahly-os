import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { currentMonthKey } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import PaymentRequests, {
  type PaymentRequestRow,
} from "@/components/dashboard/PaymentRequests";

export const dynamic = "force-dynamic";

const REQUESTS_LIMIT = 100;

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
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const BUCKET = "payment-proofs";

export default async function PaymentsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const [studentsResult, requestsResult] = await Promise.all([
    admin
      .from("students")
      .select("id, name, student_code, is_active, student_phone, parent_phone")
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
  ]);

  const students = (studentsResult.data ?? []) as {
    id: string;
    name: string;
    student_code: string;
    is_active: boolean;
    student_phone: string | null;
    parent_phone: string | null;
  }[];
  const studentById = new Map(students.map((student) => [student.id, student]));
  const requests = (requestsResult.data ?? []) as PaymentRow[];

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
    return {
      id: row.id,
      studentName: student?.name ?? "طالب محذوف",
      studentCode: student?.student_code ?? "",
      month: row.month,
      amount: Number(row.amount ?? 0),
      status: row.status as PaymentRequestRow["status"],
      requestedAt: row.requested_at,
      note: row.requested_note,
      proofUrl: row.proof_path ? signedByPath.get(row.proof_path) ?? null : null,
      proofMime: row.proof_mime,
      proofUploadedAt: row.proof_uploaded_at,
      settledAt: row.settled_at,
      linked: Boolean(row.portal_user_id),
    };
  });

  const pickerStudents = students
    .filter((student) => student.is_active)
    .map((student) => ({
      id: student.id,
      name: student.name,
      studentCode: student.student_code,
      hasPortalPhone: Boolean(student.student_phone || student.parent_phone),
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
        rows={rows}
      />
    </div>
  );
}
