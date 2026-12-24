import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ReceiptText } from "lucide-react";
import { StatusPill } from "@/components/dashboard/TeacherUI";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { formatDateAr, formatEGP, formatMonthLabel } from "@/lib/utils";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

/**
 * إيصال استلام قابل للطبع: بيتفتح من صف الدفع في لوحة المدرس بعد ما يتسجل.
 * الورقة بتطلع زي ما هي على A4، والزراير مش بتتطبع.
 */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const { data: payment } = await admin
    .from("payments")
    .select("id, student_id, month, amount, status, paid_at, settled_at, requested_at")
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{
      id: string;
      student_id: string;
      month: string;
      amount: number | string;
      status: string;
      paid_at: string | null;
      settled_at: string | null;
      requested_at: string | null;
    }>();

  if (!payment) notFound();

  const [{ data: student }, { data: teacher }] = await Promise.all([
    admin
      .from("students")
      .select("name, student_code")
      .eq("id", payment.student_id)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle<{ name: string; student_code: string }>(),
    admin
      .from("teachers")
      .select("name, subject")
      .eq("id", auth.teacherId)
      .maybeSingle<{ name: string; subject: string | null }>(),
  ]);

  const paidAt = payment.paid_at ?? payment.settled_at;
  const receiptNo = payment.id.slice(0, 8).toUpperCase();

  return (
    <div className="mx-auto max-w-2xl print:py-0">
      <div className="mb-4 flex items-center justify-between gap-3 no-print">
        <Link
          href="/dashboard/payments"
          className="link-quiet min-h-11"
        >
          <ArrowRight size={15} aria-hidden="true" />
          رجوع للمدفوعات
        </Link>
        <PrintButton label="اطبع الإيصال" />
      </div>

      <article className="overflow-hidden rounded-panel border border-line bg-surface shadow-card print:rounded-none print:border-0 print:bg-white print:shadow-none">
        <header className="sidebar-navy flex flex-wrap items-center justify-between gap-3 px-6 py-5 text-white print:bg-white print:px-0 print:text-ink">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold">
              <ReceiptText size={20} aria-hidden="true" />
              إيصال استلام مبلغ
            </h1>
            <p className="mt-1 text-sm font-semibold text-white/80 print:text-ink-soft">
              {teacher?.name ?? "—"}
              {teacher?.subject ? ` · ${teacher.subject}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-white/55 print:text-ink-muted">
              إيصال رقم <span dir="ltr" className="font-latin">{receiptNo}</span> · نظملي
            </p>
          </div>
          <span className="no-print">
            <StatusPill tone={payment.status === "paid" ? "success" : "amber"}>
              {payment.status === "paid" ? "مدفوع بالكامل" : payment.status === "partial" ? "مدفوع جزئيًا" : payment.status}
            </StatusPill>
          </span>
        </header>

        <dl className="space-y-3 px-6 py-5 text-sm print:px-0">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <dt className="font-semibold text-ink-soft">الطالب</dt>
            <dd className="font-bold text-ink">{student?.name ?? "—"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <dt className="font-semibold text-ink-soft">كود الطالب</dt>
            <dd dir="ltr" className="font-latin font-bold text-ink">{student?.student_code ?? "—"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <dt className="font-semibold text-ink-soft">عن شهر</dt>
            <dd className="font-bold text-ink">{formatMonthLabel(payment.month)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <dt className="font-semibold text-ink-soft">المبلغ</dt>
            <dd className="text-lg font-extrabold tabular-nums text-ink">{formatEGP(Number(payment.amount ?? 0))}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <dt className="font-semibold text-ink-soft">تاريخ الاستلام</dt>
            <dd className="font-bold text-ink">{paidAt ? formatDateAr(paidAt) : "—"}</dd>
          </div>
        </dl>

        <p className="px-6 pb-6 text-xs leading-6 text-ink-muted print:px-0">
          المبلغ ده اتسلّم للمدرس خارج الموقع (تحويل أو كاش)، والإيصال ده بيثبت استلامه بعد
          مراجعة إثبات التحويل. الموقع مش بيخصم أي مبلغ ومش بوابة دفع.
        </p>
      </article>
    </div>
  );
}
