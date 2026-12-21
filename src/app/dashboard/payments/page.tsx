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
  decision_note: string | null;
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

  const month = currentMonthKey();
  const [studentsResult, requestsResult, monthPaymentsResult] = await Promise.all([
    admin
      .from("students")
      .select("id, name, student_code, is_active, portal_user_id, student_phone, parent_phone")
      .eq("teacher_id", auth.teacherId)
      .order("name", { ascending: true })
      .limit(2000),
    admin
      .from("payments")
      .select(
        "id, student_id, month, amount, status, requested_at, requested_note, proof_path, proof_mime, proof_size, proof_uploaded_at, settled_at, decision_note, portal_user_id"
      )
      .eq("teacher_id", auth.teacherId)
      .not("requested_at", "is", null)
      .order("requested_at", { ascending: false })
      .limit(REQUESTS_LIMIT),
    // نفس مصدر لوحة التحكم: صفوف الشهر الحالي كلها، مش طلبات الدفع بس.
    admin
      .from("payments")
      .select("student_id, amount, status")
      .eq("teacher_id", auth.teacherId)
      .eq("month", month),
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

  // تعريف واحد للمتأخرات زي لوحة التحكم: طالب نشط ليس له سداد كامل هذا الشهر.
  const monthPayments = (monthPaymentsResult.data ?? []) as {
    student_id: string;
    amount: number;
    status: string;
  }[];
  const activeIds = students.filter((student) => student.is_active).map((student) => student.id);
  const fullyPaid = new Set(
    monthPayments.filter((row) => row.status === "paid").map((row) => row.student_id)
  );
  const partial = new Set(
    monthPayments.filter((row) => row.status === "partial").map((row) => row.student_id)
  );
  const owing = activeIds.filter((id) => !fullyPaid.has(id)).length;
  const summary = {
    month,
    paid: activeIds.length - owing,
    partial: partial.size,
    unpaid: Math.max(0, owing - partial.size),
    total: monthPayments
      .filter((row) => row.status === "paid" || row.status === "partial")
      .reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
  };

  // عزل المستأجر: البروفايلات بتتقرا بمفتاح الخدمة (بيتجاوز RLS)، فلو مرّت زي ما هي
  // كل مدرس بياخد أسماء كل الطلبة في المنصة وأرقام واتسابهم. بنقصّرها على حسابات
  // طلبة المدرس ده قبل ما تتحوّل لأي حاجة بتتبعت للعميل.
  const ownPortalIds = new Set(
    students
      .map((student) => student.portal_user_id)
      .filter((id): id is string => Boolean(id))
  );

  // SEC-27: الاستعلام نفسه محصور في حسابات طلبة المدرس ده. قبل كده كان بيقرا
  // ٥٠٠ بروفايل من كل المنصة ثم يفلتر في الكود - النتيجة اللي بتتعرض كانت صح،
  // بس السيرفر كان بيقرا بيانات مش من حقه، وأي تعديل مستقبلي كان ممكن يرسلها.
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
        subtitle="حالة السداد الشهر ده، والطلبات اللي بعتها للطلاب."
      />
      <PaymentRequests
        students={pickerStudents}
        defaultMonth={currentMonthKey()}
        monthOptions={monthOptions(currentMonthKey())}
        accounts={accounts}
        rows={rows}
        counts={counts}
        summary={summary}
        transfer={transfer}
      />
    </div>
  );
}
