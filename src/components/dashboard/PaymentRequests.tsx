"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Send, Wallet, X } from "lucide-react";
import { formatDateAr, formatEGP, formatMonthLabel, formatNumber } from "@/lib/utils";

export interface PaymentRequestRow {
  id: string;
  studentName: string;
  studentCode: string;
  month: string;
  amount: number;
  status: "paid" | "partial" | "unpaid";
  requestedAt: string | null;
  note: string | null;
  proofUrl: string | null;
  proofMime: string | null;
  proofUploadedAt: string | null;
  settledAt: string | null;
  linked: boolean;
}

interface PickerStudent {
  id: string;
  name: string;
  studentCode: string;
  hasPortalPhone: boolean;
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
  settled: { label: "تم الاستلام", className: "badge-success" },
};

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function PaymentRequests({
  students,
  defaultMonth,
  rows,
}: {
  students: PickerStudent[];
  defaultMonth: string;
  rows: PaymentRequestRow[];
}) {
  const router = useRouter();
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [month, setMonth] = useState(defaultMonth);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const awaitingCount = rows.filter((row) => stateOf(row) === "awaiting").length;
  const review = rows.filter((row) => stateOf(row) === "review").length;
  const settled = rows.filter((row) => stateOf(row) === "settled");

  async function sendRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    const value = Number(amount.replace(",", "."));
    if (!studentId) {
      setError("اختر الطالب.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError("أدخل مبلغًا أكبر من صفر.");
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
        setError(await readError(response, "تعذر إرسال طلب الدفع."));
        return;
      }

      const data = (await response.json()) as { portal_linked?: boolean };
      setFeedback(
        data.portal_linked
          ? "تم إرسال الطلب، والطالب هيشوفه في حسابه."
          : "تم إرسال الطلب. رقم الطالب مش مربوط بحساب في البوابة، فهيشوفه بعد ما رقمه يتطابق."
      );
      setAmount("");
      setNote("");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(row: PaymentRequestRow, action: "settle" | "cancel") {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const response = await fetch("/api/payments/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_id: row.id, action }),
      });
      if (!response.ok) {
        setError(await readError(response, "تعذر تنفيذ الطلب."));
        return;
      }
      setFeedback(
        action === "settle"
          ? `تم تسجيل استلام ${formatEGP(row.amount)} من ${row.studentName}.`
          : `تم إلغاء طلب ${row.studentName}.`
      );
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">طلب دفع جديد</h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-ink-muted">
            الطلب بيوصل للطالب في حسابه على البوابة، ويفضل الاشتراك غير مدفوع لحد ما تراجع الإثبات وتأكد الاستلام.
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
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="request-month" className="text-xs font-semibold text-ink-soft">
            الشهر
            <input
              id="request-month"
              className="input mt-1 w-full"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
          </label>
          <label htmlFor="request-amount" className="text-xs font-semibold text-ink-soft">
            المبلغ (جنيه)
            <input
              id="request-amount"
              className="input mt-1 w-full"
              inputMode="decimal"
              placeholder="مثال: ٤٥٠"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label htmlFor="request-note" className="text-xs font-semibold text-ink-soft">
            ملاحظة (اختياري)
            <input
              id="request-note"
              className="input mt-1 w-full"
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
          <p className="text-xs text-ink-muted">
            {formatNumber(awaitingCount)} مستني إثبات · {formatNumber(review)} مستني مراجعة ·{" "}
            {formatNumber(settled.length)} تم استلامها
          </p>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-clean min-w-[860px]">
              <thead>
                <tr>
                  <th>الطالب</th>
                  <th>الشهر</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>الإثبات</th>
                  <th />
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
                        {!row.linked ? (
                          <span className="mt-1 block text-[11px] text-ink-muted">رقم الطالب مش مربوط بحساب بوابة</span>
                        ) : null}
                      </td>
                      <td>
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
                        <div className="flex items-center justify-end gap-1.5">
                          {state === "settled" ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-700">
                              <CheckCircle2 size={14} aria-hidden="true" />
                              تم
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-primary px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => decide(row, "settle")}
                              >
                                <Wallet size={14} aria-hidden="true" />
                                تم الاستلام
                              </button>
                              <button
                                type="button"
                                className="btn-secondary px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => decide(row, "cancel")}
                                aria-label={`إلغاء طلب ${row.studentName}`}
                              >
                                <X size={14} aria-hidden="true" />
                                إلغاء
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-ink-muted">
            مفيش طلبات دفع لسه. ابعت أول طلب من الفورم فوق.
          </p>
        )}
      </section>
    </>
  );
}
