import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatEGP, formatMonthLabel } from "@/lib/utils";
import StudentSignOut from "@/components/student/StudentSignOut";
import PaymentProofUpload from "@/components/student/PaymentProofUpload";

export const metadata: Metadata = { title: "المدفوعات" };

interface StudentPaymentRow {
  id: string;
  month: string;
  amount: number | string;
  status: string;
  requested_at: string | null;
  requested_note: string | null;
  proof_uploaded_at: string | null;
  settled_at: string | null;
}
export const dynamic = "force-dynamic";

/**
 * مدفوعات الطالب: المبلغ المطلوب، وتحويل مباشر للمدرس، ورفع إثبات التحويل.
 * مفيش بوابة دفع ولا بيانات كارت، والموقع مش بيخصم أي مبلغ.
 */
export default async function StudentPaymentsPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const digits = (student.whatsapp || "").replace(/\D/g, "");
  const variants = Array.from(
    new Set(
      [digits, digits.replace(/^20/, "0"), digits.slice(-10), digits.slice(-9)].filter(
        (value) => value.length >= 9
      )
    )
  );
  const phoneClauses = variants.flatMap((value) => [
    `student_phone.eq.${value}`,
    `parent_phone.eq.${value}`,
  ]);

  let rosterIds: string[] = [];
  if (phoneClauses.length) {
    const { data: roster } = await admin
      .from("students")
      .select("id")
      .or(phoneClauses.join(","))
      .limit(20);
    rosterIds = (roster ?? []).map((row) => row.id as string);
  }

  const { data: linked } = await admin
    .from("students")
    .select("id")
    .eq("portal_user_id", student.userId);
  for (const row of linked ?? []) {
    const id = row.id as string;
    if (!rosterIds.includes(id)) rosterIds.push(id);
  }

  const ownerFilter = rosterIds.length
    ? `portal_user_id.eq.${student.userId},student_id.in.(${rosterIds.join(",")})`
    : `portal_user_id.eq.${student.userId}`;

  const { data } = await admin
    .from("payments")
    .select("id, month, amount, status, requested_at, requested_note, proof_uploaded_at, settled_at")
    .or(ownerFilter)
    .not("requested_at", "is", null)
    .order("requested_at", { ascending: false })
    .limit(24);

  const requests = (data ?? []) as StudentPaymentRow[];

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">حسابك</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">المدفوعات</h1>
        </div>
        <StudentSignOut />
      </header>

      <p className="mt-4 rounded-card border border-line bg-surface-muted px-4 py-3 text-xs leading-6 text-ink-soft">
        الدفع بيتم مباشرة للمدرس: تحوّل المبلغ على رقمه، وبعدها ترفع صورة التحويل هنا. الموقع مش بيخصم
        أي مبلغ ومش بياخد بيانات كارت. لو مش عارف رقم التحويل، كلّم المدرس.
      </p>

      {requests.length ? (
        <div className="mt-5 space-y-3">
          {requests.map((request) => {
            const settled = Boolean(request.settled_at);
            const proofSent = Boolean(request.proof_uploaded_at);
            return (
              <section key={request.id} className="card px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-ink">{formatMonthLabel(request.month)}</h2>
                    <p className="mt-1 text-xl font-bold text-ink">{formatEGP(Number(request.amount ?? 0))}</p>
                    {request.requested_note ? (
                      <p className="mt-1 text-xs leading-6 text-ink-muted">{request.requested_note}</p>
                    ) : null}
                  </div>
                  {settled ? (
                    <span className="badge-success inline-flex items-center gap-1">
                      <CheckCircle2 size={13} aria-hidden="true" />
                      تم الاستلام
                    </span>
                  ) : proofSent ? (
                    <span className="badge-sky">إثباتك وصل</span>
                  ) : (
                    <span className="badge-warning">مطلوب منك</span>
                  )}
                </div>

                {settled ? (
                  <div className="mt-3 space-y-0.5 text-xs leading-6 text-ink-muted">
                    <p>المدرس أكد استلام المبلغ</p>
                    {request.settled_at ? <p>{formatDateAr(request.settled_at)}</p> : null}
                  </div>
                ) : proofSent ? (
                  <div className="mt-3 space-y-0.5 text-xs leading-6 text-ink-muted">
                    <p>إثبات التحويل وصل ومستني مراجعة المدرس</p>
                    {request.proof_uploaded_at ? <p>{formatDateAr(request.proof_uploaded_at)}</p> : null}
                    <p>تقدر ترفع إثبات تاني لو غلطت</p>
                  </div>
                ) : null}

                {!settled ? <PaymentProofUpload paymentId={request.id} alreadySent={proofSent} /> : null}
              </section>
            );
          })}
        </div>
      ) : (
        <p className="mt-5 rounded-card border border-line px-4 py-10 text-center text-sm text-ink-muted">
          مفيش مبلغ مطلوب منك دلوقتي.
        </p>
      )}

      <Link
        href="/student/today"
        className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:underline"
      >
        <ArrowRight size={16} aria-hidden="true" />
        رجوع للنهاردة
      </Link>
    </main>
  );
}
