"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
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

const STATE_LABELS: Record<State, { label: string; tone: "amber" | "blue" | "success" }> = {
  awaiting: { label: "مستني إثبات", tone: "amber" },
  review: { label: "إثبات مستني مراجعة", tone: "blue" },
  settled: { label: "الفلوس وصلت", tone: "success" },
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
      <SectionCard title={`حالة السداد — ${formatMonthLabel(summary.month)}`} subtitle="أرقام الشهر ده، نفس اللي في الرئيسية" icon="wallet" tone="violet" ariaLabel="حالة السداد">
        <dl className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
          <div className="rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3">
            <dt className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">مدفوع بالكامل</dt>
            <dd className="mt-0.5 text-base font-bold tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]">
              {countPhrase(summary.paid, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3">
            <dt className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">دفع جزء</dt>
            <dd className="mt-0.5 text-base font-bold tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]">
              {countPhrase(summary.partial, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3">
            <dt className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">لسه ما دفعش</dt>
            <dd className="mt-0.5 text-base font-bold tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]">
              {countPhrase(summary.unpaid, STUDENTS)}
            </dd>
          </div>
          <div className="rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3">
            <dt className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">المحصّل الشهر ده</dt>
            <dd className="mt-0.5 text-base font-bold tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]">{formatEGP(summary.total)}</dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard title="طلب دفع جديد" subtitle="اختار الطالب والشهر والمبلغ، وابعت الطلب" icon="send" tone="blue">
        <form onSubmit={sendRequest} className="grid gap-3 p-4 sm:p-5 md:grid-cols-4">
          <label htmlFor="request-student" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
            الطالب
            <select
              id="request-student"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full"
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
          <label htmlFor="request-month" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
            الشهر
            <select
              id="request-month"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full"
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
          <label htmlFor="request-amount" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
            المبلغ (جنيه)
            <input
              id="request-amount"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full text-right"
              dir="rtl"
              inputMode="decimal"
              placeholder="مثال: 450"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label htmlFor="request-note" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
            ملاحظة (اختياري)
            <input
              id="request-note"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full text-right"
              dir="rtl"
              placeholder="مثال: الشهر ده فيه حصتين زيادة"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
            />
          </label>
          <div className="md:col-span-4">
            <button type="submit" className="nz-btn nz-sm" disabled={busy || !students.length}>
              <DemoIcon name="send" size={16} aria-hidden="true" />
              ابعت طلب الدفع
            </button>
          </div>
        </form>
      </SectionCard>

      {error ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">{error}</p>
      ) : null}
      {feedback ? (
        <p role="status" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]">{feedback}</p>
      ) : null}

      <SectionCard
        title="الطلبات"
        subtitle="إثباتات التحويل ومراجعتها وتأكيد الاستلام"
        icon="receipt"
        tone="teal"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold tabular-nums text-[light-dark(#5d6d8c,#a9b8d2)]">
              {formatNumber(counts.total)} طلب
            </span>
            <StatusPill tone="amber">{formatNumber(counts.awaiting)} مستني إثبات</StatusPill>
            <StatusPill tone="blue">{formatNumber(counts.review)} مستني مراجعة</StatusPill>
            <StatusPill tone="success">{formatNumber(counts.settled)} تم استلامها</StatusPill>
          </div>
        }
      >

        {rows.length ? (
          <div className="nz-tbl-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">الشهر</th>
                  <th scope="col">المبلغ</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">الإثبات</th>
                  <th scope="col">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const state = stateOf(row);
                  const badge = STATE_LABELS[state];
                  return (
                    <tr key={row.id}>
                      <td>
                        <span className="flex items-center gap-2.5 font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]"><AvatarInitials name={row.studentName} tone="violet" size={32} />{row.studentName}</span>
                        <span dir="ltr" className="font-latin block text-right text-xs tracking-wider text-[light-dark(#5d6d8c,#a9b8d2)]">
                          {row.studentCode}
                        </span>
                        {row.note ? (
                          <span className="mt-1 block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{row.note}</span>
                        ) : null}
                        <details className="mt-1">
                          <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-[light-dark(#0d43b8,#9dc2ff)]">
                            {row.linkedName ? `بوابة الطالب: ${row.linkedName}` : "مش مربوط بحساب بوابة — اربط"}
                          </summary>
                          <div className="mt-1.5 space-y-1.5">
                            {row.linkedName ? (
                              <button
                                type="button"
                                className="nz-ghost-btn px-3 text-xs"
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
                                <select name="portal_user_id" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 min-h-11 w-auto px-2 py-1 text-xs" defaultValue="">
                                  <option value="">اختار حساب البوابة</option>
                                  {accounts.map((account) => (
                                    <option key={account.id} value={account.id}>
                                      {account.name}
                                      {account.whatsapp ? ` — ${account.whatsapp}` : ""}
                                    </option>
                                  ))}
                                </select>
                                <button type="submit" className="nz-btn nz-sm px-3 text-xs" disabled={busy}>
                                  <DemoIcon name="link" size={12} aria-hidden="true" />
                                  ربط
                                </button>
                              </form>
                            )}
                          </div>
                        </details>
                      </td>
                      <td className="text-sm">{formatMonthLabel(row.month)}</td>
                      <td className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{formatEGP(row.amount)}</td>
                      <td>
                        <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                        {row.requestedAt ? (
                          <span className="mt-1 block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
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
                            width={64}
                            height={64}
                            loading="lazy"
                            decoding="async"
                            className="mb-1.5 h-16 w-16 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] object-cover"
                          />
                        ) : null}
                        {row.proofUrl ? (
                          <a
                            href={row.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="nz-mini-btn min-h-11"
                          >
                            <DemoIcon name="doc" size={14} aria-hidden="true" />
                            افتح الإثبات
                          </a>
                        ) : (
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">لسه مرفوع</span>
                        )}
                        {row.proofUploadedAt ? (
                          <span className="mt-1 block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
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
                              className="nz-mini-btn min-h-11"
                            >
                              <DemoIcon name="doc" size={14} aria-hidden="true" />
                              الإيصال
                            </Link>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="nz-btn nz-sm px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => decide(row, "settle")}
                              >
                                <DemoIcon name="wallet" size={14} aria-hidden="true" />
                                الفلوس وصلت
                              </button>
                              <button
                                type="button"
                                className="nz-ghost-btn px-2.5 py-1.5"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingId(row.id);
                                  setRejectReason("");
                                }}
                                aria-label={`رفض طلب ${row.studentName}`}
                              >
                                <DemoIcon name="x" size={14} aria-hidden="true" />
                                رفض
                              </button>
                            </>
                          )}
                        </div>
                        {rejectingId === row.id ? (
                          <div className="mt-2 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#edf1f8,#1b2947)] p-2 text-right">
                            <label
                              htmlFor={`reason-${row.id}`}
                              className="text-xs font-bold text-[light-dark(#334155,#c3d2ea)]"
                            >
                              سبب الرفض (الطالب هيشوفه)
                            </label>
                            <textarea
                              id={`reason-${row.id}`}
                              value={rejectReason}
                              onChange={(event) => setRejectReason(event.target.value)}
                              rows={2}
                              maxLength={300}
                              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1"
                              placeholder="مثال: الصورة مش واضحة، أو المبلغ أقل من المطلوب"
                            />
                            <div className="mt-1.5 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                className="nz-ghost-btn px-2.5 py-1.5"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectReason("");
                                }}
                              >
                                تراجع
                              </button>
                              <button
                                type="button"
                                className="nz-btn nz-sm !bg-[#c22a4a] px-2.5 py-1.5"
                                disabled={busy || rejectReason.trim().length < 3}
                                onClick={() => decide(row, "cancel", rejectReason.trim())}
                              >
                                أرسل الرفض
                              </button>
                            </div>
                          </div>
                        ) : null}
                        {row.decisionNote && row.status !== "paid" ? (
                          <p className="mt-1.5 text-xs font-semibold text-danger-700">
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
          <EmptyState
            icon="receipt"
            tone="teal"
            title="مفيش طلبات دفع لسه"
            body="ابعت أول طلب من النموذج اللي فوق: الطالب هيشوفه في حسابه ويرفع صورة التحويل، والطلب بيفضل مستني لحد ما تراجع الصورة وتأكّد إن الفلوس وصلت."
          />
        )}
      </SectionCard>
    </>
  );
}
