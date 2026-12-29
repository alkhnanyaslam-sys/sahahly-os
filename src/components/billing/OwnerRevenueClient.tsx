"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateAr, formatEGP } from "@/lib/utils";
import { EmptyState, SectionCard } from "@/components/dashboard/TeacherUI";
import type { RevenueAdjustment } from "@/lib/billing-server";

interface Props {
  invoiceRevenue: number;
  adjustments: RevenueAdjustment[];
}

/**
 * إيرادات المنصة القابلة للتعديل في أي وقت: الفواتير المدفوعة ثابتة
 * كما هي، والمالك يضيف/يعدّل/يحذف بنود تسوية موقّعة بسبب مكتوب،
 * وكل تغيير بسجل تدقيق فيه قبل وبعد.
 */
export default function OwnerRevenueClient(props: Props) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const adjustmentsTotal = props.adjustments.reduce((sum, row) => sum + row.amount, 0);
  const total = props.invoiceRevenue + adjustmentsTotal;

  async function send(body: Record<string, unknown>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revenue_adjustment", ...body }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(data.error ?? "العملية فشلت. جرّب تاني.");
        return;
      }
      setMessage(success);
      setAmount("");
      setReason("");
      setEditingId(null);
      router.refresh();
    } catch {
      setMessage("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {message ? (
        <p role="status" className="nz-x-alert info px-3 py-2 text-sm font-semibold">
          {message}
        </p>
      ) : null}

      <section className="nz-x-metrics">
        <article className="nz-x-metric">
          <span className="k">إيراد الفواتير المدفوعة</span>
          <div className="v">{formatEGP(props.invoiceRevenue)}</div>
          <span className="d">فواتير معتمدة بس، منح الإدارة مستبعد</span>
        </article>
        <article className="nz-x-metric">
          <span className="k">بنود التسوية</span>
          <div className="v">{formatEGP(adjustmentsTotal)}</div>
          <span className="d">{props.adjustments.length} بند قابل للتعديل في أي وقت</span>
        </article>
        <article className="nz-x-metric">
          <span className="k">إجمالي الإيرادات</span>
          <div className="v">{formatEGP(total)}</div>
          <span className="d">فواتير + تسويات المالك</span>
        </article>
      </section>

      <SectionCard
        title={editingId ? "تعديل بند تسوية" : "إضافة بند تسوية إيرادات"}
        subtitle="مبلغ موجب يزوّد الإيرادات وسالب ينقّصها، بسبب مكتوب — وكل تغيير بيتسجل في سجل التدقيق بقبل وبعد. الفواتير الحقيقية ما بتتعدلش."
        icon="wallet"
        tone="teal"
        bodyClassName="space-y-4 p-4 sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            المبلغ بالجنيه (+ أو −)
            <input
              className="nz-x-input"
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="مثال: 500 أو ‎-200"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            السبب
            <input
              className="nz-x-input"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="مثال: دفعة كاش بره النظام / رد مبلغ لطالب"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="nz-x-btn"
            disabled={busy || !amount || Number(amount) === 0 || !reason.trim()}
            onClick={() =>
              void send(
                editingId
                  ? { operation: "update", id: editingId, amount: Number(amount), reason: reason.trim() }
                  : { operation: "create", amount: Number(amount), reason: reason.trim() },
                editingId ? "اتعدّل بند التسوية واتسجل في التدقيق." : "اتضاف بند التسوية واتسجل في التدقيق."
              )
            }
          >
            {busy ? "بيتسجل…" : editingId ? "احفظ التعديل" : "أضف بند التسوية"}
          </button>
          {editingId ? (
            <button
              type="button"
              className="nz-x-ghost"
              disabled={busy}
              onClick={() => {
                setEditingId(null);
                setAmount("");
                setReason("");
              }}
            >
              إلغاء التعديل
            </button>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard
        title="بنود التسوية"
        subtitle="عدّل أو احذف أي بند في أي وقت — التغيير بيسمع في الإجمالي فورًا وبيتسجل."
        icon="doc"
        tone="violet"
        bodyClassName="space-y-3 p-4 sm:p-5"
      >
        {props.adjustments.length ? (
          <ul className="divide-y nz-x-divide text-sm">
            {props.adjustments.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  <span className="font-bold nz-x-ink">
                    {row.amount > 0 ? "+" : ""}
                    {formatEGP(row.amount)}
                  </span>
                  <span className="nz-x-muted"> · {row.reason}</span>
                  <span className="block nz-x-muted">
                    {formatDateAr(row.created_at)}
                    {row.updated_at ? ` · آخر تعديل ${formatDateAr(row.updated_at)}` : ""}
                  </span>
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="nz-x-ghost"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(row.id);
                      setAmount(String(row.amount));
                      setReason(row.reason);
                    }}
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    className="nz-x-ghost"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`تحذف بند تسوية ${formatEGP(row.amount)} (${row.reason})؟`)) {
                        void send({ operation: "delete", id: row.id }, "اتحذف بند التسوية واتسجل في التدقيق.");
                      }
                    }}
                  >
                    حذف
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="wallet"
            title="مفيش بنود تسوية لسه"
            body="الإيرادات دلوقتي من الفواتير المدفوعة بس. أضف بند لو فيه دفعة أو رد بره الفواتير."
          />
        )}
      </SectionCard>
    </div>
  );
}
