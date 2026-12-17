"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Link2, Send, Wallet, X } from "lucide-react";
import { formatDateAr, formatEGP, formatMonthLabel, formatNumber } from "@/lib/utils";
import { countPhrase, STUDENTS } from "@/lib/arabic-count";
import { paymentDraft } from "@/lib/whatsapp-link";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";

export interface PortalAccount {
  id: string;
  name: string;
  whatsapp: string;
}

export interface PaymentRequestRow {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  parentPhone: string | null;
  studentPhone: string | null;
  month: string;
  amount: number;
  status: "paid" | "partial" | "unpaid";
  requestedAt: string | null;
  note: string | null;
  proofUrl: string | null;
  proofUploadedAt: string | null;
  settledAt: string | null;
  decisionNote: string | null;
  linkedName: string | null;
}

interface PickerStudent {
  id: string;
  name: string;
  studentCode: string;
  linkedName: string | null;
}

type State = "awaiting" | "review" | "settled";

function stateOf(row: PaymentRequestRow): State {
  if (row.settledAt) return "settled";
  if (row.proofUrl || row.proofUploadedAt) return "review";
  return "awaiting";
}

const STATE_LABELS: Record<State, { label: string; className: string }> = {
  awaiting: { label: "مستني إثبات", className: "badge-warning" },
  review: { label: "إثبات مستني مراجعة", className: "badge-sky" },
  settled: { label: "الفلوس وصلت", className: "badge-success" },
};

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export interface MonthSummary {
  month: string;
  paid: number;
  partial: number;
  unpaid: number;
  total: number;
}

export default function PaymentRequests({
  students,
  defaultMonth,
  monthOptions,
  accounts,
  rows,
  counts,
  transfer,
  summary,
}: {
  students: PickerStudent[];
  defaultMonth: string;
  monthOptions: { value: string; label: string }[];
  accounts: PortalAccount[];
  rows: PaymentRequestRow[];
  counts: { awaiting: number; review: number; settled: number; total: number };
  transfer: { number: string; wallet: string };
  /** حالة السداد الفعلية للشهر، من نفس جدول المدفوعات اللي لوحة التحكم بتقرأ منه. */
  summary: MonthSummary;
}) {
  const router = useRouter();
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [month, setMonth] = useState(defaultMonth);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // الرفض لازم سبب مكتوب: المدرس بيكتبه في نفس الصف، والطالب بيشوفه.
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const months = monthOptions.some((option) => option.value === month)
    ? monthOptions
    : [{ value: month, label: formatMonthLabel(month) }, ...monthOptions];

  async function sendRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    const value = Number(amount.replace(",", ".").replace(/[0-9]/g, (d) => String("0123456789".indexOf(d))));
    if (!studentId) {
      setError("اختار الطالب.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError("اكتب مبلغ أكبر من صفر.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/payments/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId,
          month,
          amount: value,
          note: note.trim() || undefined,
        }),
      });

      if (!response.ok) {
        setError(await readError(response, "مقدرناش نبعت طلب الدفع. جرّب تاني."));
        return;
      }

      const data = (await response.json()) as { portal_linked?: boolean };
      setFeedback(
        data.portal_linked
          ? "الطلب اتبعت، والطالب هيشوفه في حسابه."
          : "الطلب اتبعت. الطالب مش مربوط بحساب بوابة، اربط حسابه من الجدول تحت وهو هيشوفه."
      );
      setAmount("");
      setNote("");
      router.refresh();
    } catch {
      setError("مش قادرين نوصل للسيرفر. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(row: PaymentRequestRow, action: "settle" | "cancel", reason?: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const response = await fetch("/api/payments/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_id: row.id, action, reason }),
      });
      if (!response.ok) {
        setError(await readError(response, "مقدرناش ننفّذ الطلب. جرّب تاني."));
        return;
      }
      setFeedback(
        action === "settle"
          ? `تم تسجيل استلام ${formatEGP(row.amount)} من ${row.studentName}.`
          : `تم رفض طلب ${row.studentName}، والسبب اتسجل.`
      );
      setRejectingId(null);
      setRejectReason("");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function link(row: PaymentRequestRow, portalUserId: string | null) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const response = await fetch("/api/students/portal-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: row.studentId, portal_user_id: portalUserId }),
      });
      if (!response.ok) {
        setError(await readError(response, "مقدرناش نحفظ الربط. جرّب تاني."));
        return;
      }
      setFeedback(
        portalUserId
          ? `تم ربط ${row.studentName} بحساب البوابة، والطلبات المفتوحة بقت في حسابه.`
          : `تم فك ربط ${row.studentName}.`
      );
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card overflow-hidden" aria-label="حالة السداد">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">
            حالة السداد — {formatMonthLabel(summary.month)}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-ink-muted">
            أرقام الشهر ده، نفس اللي في الرئيسية.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4">
          <div className="rounded-xl bg-surface-muted px-3 py-2">
            <dt className="text-xs font-semibold text-ink-soft">مدفوع بالكامل</dt>
            <dd className="mt-0.5 text-base font-bold text-ink">
              {countPhrase(summary.paid, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-xl bg-surface-muted px-3 py-2">
            <dt className="text-xs font-semibold text-ink-soft">دفع جزء</dt>
            <dd className="mt-0.5 text-base font-bold text-ink">
              {countPhrase(summary.partial, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-xl bg-surface-muted px-3 py-2">
            <dt className="text-xs font-semibold text-ink-soft">لسه ما دفعش</dt>
            <dd className="mt-0.5 text-base font-bold text-ink">
              {countPhrase(summary.unpaid, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-xl bg-surface-muted px-3 py-2">
            <dt className="text-xs font-semibold text-ink-soft">المحصّل الشهر ده</dt>
            <dd className="mt-0.5 text-base font-bold text-ink">{formatEGP(summary.total)}</dd>
          </div>
        </dl>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">طلب دفع جديد</h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-ink-muted">
            اختار الطالب والشهر والمبلغ، وابعت الطلب.
          </p>
        </div>
        <form onSubmit={sendRequest} className="grid gap-3 px-5 py-4 md:grid-cols-4">
          <label htmlFor="request-student" className="text-xs font-semibold text-ink-soft">
            الطالب
            <select
              id="request-student"
              className="input mt-1 w-full"
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
            >
              {students.length ? null : <option value="">مفيش طلاب نشطين</option>}
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name} — {student.studentCode}
                  {student.linkedName ? " (مربوط)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="request-month" className="text-xs font-semibold text-ink-soft">
            الشهر
            <select
              id="request-month"
              className="input mt-1 w-full"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              {months.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="request-amount" className="text-xs font-semibold text-ink-soft">
            المبلغ (جنيه)
            <input
              id="request-amount"
              className="input mt-1 w-full text-right"
              dir="rtl"
              inputMode="decimal"
              placeholder="مثال: 450"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label htmlFor="request-note" className="text-xs font-semibold text-ink-soft">
            ملاحظة (اختياري)
            <input
              id="request-note"
              className="input mt-1 w-full text-right"
              dir="rtl"
              placeholder="مثال: الشهر ده فيه حصتين زيادة"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
            />
          </label>
          <div className="md:col-span-4">
            <button type="submit" className="btn-primary" disabled={busy || !students.length}>
              <Send size={16} aria-hidden="true" />
              ابعت طلب الدفع
            </button>
          </div>
        </form>
      </section>

      {error ? (
        <p className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">{error}</p>
      ) : null}
      {feedback ? (
        <p className="rounded-xl border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700">{feedback}</p>
      ) : null}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">الطلبات</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted">
              {formatNumber(counts.total)} طلب
            </span>
            <span className="badge-warning">{formatNumber(counts.awaiting)} مستني إثبات</span>
            <span className="badge-sky">{formatNumber(counts.review)} مستني مراجعة</span>
            <span className="badge-success">{formatNumber(counts.settled)} تم استلامها</span>
          </div>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-clean min-w-[900px]">
              <thead>
                <tr>
                  <th>الطالب</th>
                  <th>الشهر</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>الإثبات</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const state = stateOf(row);
                  const badge = STATE_LABELS[state];
                  return (
                    <tr key={row.id}>
                      <td>
                        <span className="block font-semibold text-ink">{row.studentName}</span>
                        <span dir="ltr" className="font-latin block text-right text-[11px] tracking-wider text-ink-muted">
                          {row.studentCode}
                        </span>
                        {row.note ? (
                          <span className="mt-1 block text-xs text-ink-muted">{row.note}</span>
                        ) : null}
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[11px] font-semibold text-sky-700">
                            {row.linkedName ? `بوابة الطالب: ${row.linkedName}` : "مش مربوط بحساب بوابة — اربط"}
                          </summary>
                          <div className="mt-1.5 space-y-1.5">
                            {row.linkedName ? (
                              <button
                                type="button"
                                className="btn-secondary px-2 py-1 text-[11px]"
                                disabled={busy}
                                onClick={() => link(row, null)}
                              >
                                فك الربط
                              </button>
                            ) : (
                              <form
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  const value = new FormData(event.currentTarget).get("portal_user_id");
                                  if (typeof value === "string" && value) link(row, value);
                                }}
                                className="flex items-center gap-1.5"
                              >
                                <select name="portal_user_id" className="input px-2 py-1 text-[11px]" defaultValue="">
                                  <option value="">اختار حساب البوابة</option>
                                  {accounts.map((account) => (
                                    <option key={account.id} value={account.id}>
                                      {account.name}
                                      {account.whatsapp ? ` — ${account.whatsapp}` : ""}
                                    </option>
                                  ))}
                                </select>
                                <button type="submit" className="btn-primary px-2 py-1 text-[11px]" disabled={busy}>
                                  <Link2 size={12} aria-hidden="true" />
                                  ربط
                                </button>
                              </form>
                            )}
                          </div>
                        </details>
                      </td>
                      <td className="text-sm">{formatMonthLabel(row.month)}</td>
                      <td className="font-semibold text-ink">{formatEGP(row.amount)}</td>
                      <td>
                        <span className={badge.className}>{badge.label}</span>
                        {row.requestedAt ? (
                          <span className="mt-1 block text-[11px] text-ink-muted">
                            اتبعت {formatDateAr(row.requestedAt)}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {row.proofUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.proofUrl}
                            alt={`إثبات تحويل ${row.studentName}`}
                            className="mb-1.5 h-16 w-16 rounded-lg border border-line object-cover"
                          />
                        ) : null}
                        {row.proofUrl ? (
                          <a
                            href={row.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline"
                          >
                            <FileText size={14} aria-hidden="true" />
                            افتح الإثبات
                          </a>
                        ) : (
                          <span className="text-xs text-ink-muted">لسه مرفوع</span>
                        )}
                        {row.proofUploadedAt ? (
                          <span className="mt-1 block text-[11px] text-ink-muted">
                            اترفع {formatDateAr(row.proofUploadedAt)}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <WhatsAppAction
                            phone={row.parentPhone ?? row.studentPhone}
                            compact
                            message={paymentDraft({
                              studentName: row.studentName,
                              monthLabel: formatMonthLabel(row.month),
                              amountLabel: `${formatNumber(row.amount)} جنيه`,
                              transferNumber: transfer.number,
                              wallet: transfer.wallet,
                              studentCode: row.studentCode,
                            })}
                          />
                          {state === "settled" ? (
                            <Link
                              href={`/dashboard/payments/${row.id}/receipt`}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline"
                            >
                              <FileText size={14} aria-hidden="true" />
                              الإيصال
                            </Link>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-primary px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => decide(row, "settle")}
                              >
                                <Wallet size={14} aria-hidden="true" />
                                الفلوس وصلت
                              </button>
                              <button
                                type="button"
                                className="btn-secondary px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingId(row.id);
                                  setRejectReason("");
                                }}
                                aria-label={`رفض طلب ${row.studentName}`}
                              >
                                <X size={14} aria-hidden="true" />
                                رفض
                              </button>
                            </>
                          )}
                        </div>
                        {rejectingId === row.id ? (
                          <div className="mt-2 rounded-xl border border-line bg-surface-muted p-2 text-right">
                            <label
                              htmlFor={`reason-${row.id}`}
                              className="text-[11px] font-bold text-ink-soft"
                            >
                              سبب الرفض (الطالب هيشوفه)
                            </label>
                            <textarea
                              id={`reason-${row.id}`}
                              value={rejectReason}
                              onChange={(event) => setRejectReason(event.target.value)}
                              rows={2}
                              maxLength={300}
                              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-xs text-ink"
                              placeholder="مثال: الصورة مش واضحة، أو المبلغ أقل من المطلوب"
                            />
                            <div className="mt-1.5 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                className="btn-secondary px-2.5 py-1.5"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectReason("");
                                }}
                              >
                                تراجع
                              </button>
                              <button
                                type="button"
                                className="btn-primary px-2.5 py-1.5"
                                disabled={busy || rejectReason.trim().length < 3}
                                onClick={() => decide(row, "cancel", rejectReason.trim())}
                              >
                                أرسل الرفض
                              </button>
                            </div>
                          </div>
                        ) : null}
                        {row.decisionNote && row.status !== "paid" ? (
                          <p className="mt-1.5 text-[11px] font-semibold text-danger-700">
                            سبب الرفض: {row.decisionNote}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-ink-muted">
            مفيش طلبات دفع لسه. ابعت أول طلب من النموذج اللي فوق: الطالب هيشوفه في حسابه على البوابة ويرفع صورة التحويل من عنده، والطلب بيفضل مستني لحد ما تراجع الصورة وتأكّد إن الفلوس وصلت.
          </p>
        )}
      </section>
    </>
  );
}
