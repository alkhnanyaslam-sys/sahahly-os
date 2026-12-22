"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BILLING_CODES,
  INVOICE_STATUS_LABELS,
  METHOD_LABELS,
  PAYMENT_DETAIL_FIELDS,
  SUBSCRIPTION_STATUS_LABELS,
  effectiveSubscriptionStatus,
  planPriceLabel,
  type BillingInvoice,
  type BillingPlan,
  type BillingSubscription,
  type PaymentDetails,
} from "@/lib/billing";
import { formatDateAr, formatEGP } from "@/lib/utils";

export interface OwnerInvoice extends BillingInvoice {
  subject_name: string;
  proof_url: string | null;
}
export interface OwnerSubscription extends BillingSubscription {
  subject_name: string;
}
export interface GrantAccount {
  id: string;
  audience: "teacher" | "student";
  name: string;
}

interface Props {
  pending: OwnerInvoice[];
  recentInvoices: OwnerInvoice[];
  subscriptions: OwnerSubscription[];
  plans: BillingPlan[];
  paymentDetails: PaymentDetails;
  accounts: GrantAccount[];
}

async function postBilling(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch("/api/owner/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, error: data.error ?? "العملية فشلت. جرّب تاني." };
    return { ok: true };
  } catch {
    return { ok: false, error: "الاتصال وقع. جرّب تاني." };
  }
}

export default function OwnerBillingClient(props: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [grantAudience, setGrantAudience] = useState<"teacher" | "student">("student");
  const [grantSubject, setGrantSubject] = useState("");
  const [grantPlan, setGrantPlan] = useState("");
  // مفتاح منح واحد لكل محاولة: إعادة الإرسال بعد وقعة شبكة ما تمدّدش مرتين،
  // وبيتجدد بعد نجاح المنح عشان المنح اللي بعده يكون عملية جديدة.
  const [grantKey, setGrantKey] = useState(() => `grant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [details, setDetails] = useState<PaymentDetails>(props.paymentDetails);
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<Record<string, string>>({});

  async function run(key: string, body: Record<string, unknown>, success: string, onSuccess?: () => void) {
    setBusy(key);
    setMessage(null);
    const result = await postBilling(body);
    setBusy(null);
    if (!result.ok) setMessage(result.error ?? "العملية فشلت.");
    else {
      onSuccess?.();
      setMessage(success);
      router.refresh();
    }
  }

  const grantPlans = props.plans.filter((plan) => plan.audience === grantAudience && plan.id);
  const grantAccounts = props.accounts.filter((account) => account.audience === grantAudience);

  return (
    <div className="space-y-6">
      {message ? (
        <p role="status" className="alert-info px-3 py-2 text-sm font-semibold">{message}</p>
      ) : null}

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">
          طلبات تفعيل واتساب بانتظار الاعتماد ({props.pending.length})
        </h2>
        <p className="text-sm text-ink-muted">
          الاعتماد معناه إنك أكدت استلام الدفع اليدوي بره الموقع، وساعتها بس الباقة بتتفعّل
          والفاتورة بتتسجل مدفوعة. الرفض بيقفل الطلب من غير أي تفعيل.
        </p>
        {props.pending.length ? (
          <ul className="divide-y divide-line">
            {props.pending.map((invoice) => (
              <li key={invoice.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {invoice.subject_name} ({invoice.audience === "teacher" ? "مدرس" : "طالب"}) ·{" "}
                    {invoice.plan_name} · {formatEGP(invoice.amount)}
                  </span>
                  <span className="tabular-nums text-ink-muted">{invoice.invoice_number}</span>
                </div>
                <p className="text-ink-muted">
                  {METHOD_LABELS[invoice.method] ?? invoice.method} · اتسجل {formatDateAr(invoice.created_at)}
                  {invoice.payer_reference ? ` · مرجع الدافع: ${invoice.payer_reference}` : null}
                  {invoice.transfer_reference ? ` · رقم العملية: ${invoice.transfer_reference}` : null}
                  {invoice.note ? ` · ملاحظة: ${invoice.note}` : null}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {invoice.proof_url ? (
                    <a href={invoice.proof_url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary px-3 text-sm">
                      شوف إثبات التحويل
                    </a>
                  ) : (
                    <span className="text-ink-muted">مفيش إثبات مرفوع — التأكيد من محادثة واتساب.</span>
                  )}
                  <input
                    className="input max-w-xs"
                    placeholder="ملاحظة (اختياري)"
                    value={notes[invoice.id] ?? ""}
                    onChange={(event) => setNotes({ ...notes, [invoice.id]: event.target.value })}
                  />
                  <button
                    type="button"
                    disabled={busy === invoice.id}
                    className="btn btn-primary px-4 disabled:opacity-60"
                    onClick={() => {
                      if (window.confirm(`تأكيد استلام ${formatEGP(invoice.amount)} وتفعيل ${invoice.plan_name} لـ${invoice.subject_name}؟`)) {
                        void run(
                          invoice.id,
                          { action: "review", invoice_id: invoice.id, decision: "approve", note: notes[invoice.id] || undefined },
                          "اتعتمد الطلب واتفعّلت الباقة."
                        );
                      }
                    }}
                  >
                    اعتماد وتفعيل
                  </button>
                  <button
                    type="button"
                    disabled={busy === invoice.id}
                    className="btn btn-ghost px-3 disabled:opacity-60"
                    onClick={() => {
                      if (window.confirm("ترفض طلب التفعيل ده؟")) {
                        void run(
                          invoice.id,
                          { action: "review", invoice_id: invoice.id, decision: "reject", note: notes[invoice.id] || undefined },
                          "اترفض الطلب."
                        );
                      }
                    }}
                  >
                    رفض
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">مفيش طلبات معلّقة دلوقتي.</p>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">منح أو تمديد إداري</h2>
        <p className="text-sm text-ink-muted">
          منح مباشر من غير دفع — بيتسجل فاتورة صفر «منح من الإدارة» ومش بيتحسب إيراد أبدًا.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-sm font-bold text-ink">
            النوع
            <select
              className="input"
              value={grantAudience}
              onChange={(event) => {
                setGrantAudience(event.target.value as "teacher" | "student");
                setGrantSubject("");
                setGrantPlan("");
              }}
            >
              <option value="student">طالب منصة</option>
              <option value="teacher">مدرس</option>
            </select>
          </label>
          <label className="space-y-1 text-sm font-bold text-ink">
            الحساب
            <select className="input" value={grantSubject} onChange={(event) => setGrantSubject(event.target.value)}>
              <option value="">اختار حساب…</option>
              {grantAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-bold text-ink">
            الخطة
            <select className="input" value={grantPlan} onChange={(event) => setGrantPlan(event.target.value)}>
              <option value="">اختار خطة…</option>
              {grantPlans.map((plan) => (
                <option key={plan.id} value={plan.id ?? ""}>
                  {plan.name} — {planPriceLabel(plan)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!grantSubject || !grantPlan || busy === "grant"}
            className="btn btn-primary px-4 disabled:opacity-60"
            onClick={() =>
              void run(
                "grant",
                {
                  action: "grant",
                  audience: grantAudience,
                  subject_id: grantSubject,
                  plan_id: grantPlan,
                  idempotency_key: grantKey,
                },
                "اتمنح الاشتراك واتفعّل.",
                () => setGrantKey(`grant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
              )
            }
          >
            منح وتفعيل
          </button>
        </div>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">الاشتراكات</h2>
        {props.subscriptions.length ? (
          <div className="table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الحساب</th><th>النوع</th><th>الباقة</th><th>الحالة</th><th>ينتهي في</th><th>المصدر</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {props.subscriptions.map((sub) => {
                  const status = effectiveSubscriptionStatus(sub);
                  return (
                    <tr key={sub.id}>
                      <td className="font-bold text-ink">{sub.subject_name}</td>
                      <td>{sub.audience === "teacher" ? "مدرس" : "طالب"}</td>
                      <td>{sub.plan_code}</td>
                      <td>{status === "none" ? "—" : SUBSCRIPTION_STATUS_LABELS[status]}</td>
                      <td className="tabular-nums">{sub.ends_at ? formatDateAr(sub.ends_at) : "بدون نهاية"}</td>
                      <td>{sub.source === "owner_grant" ? "منح إداري" : "دفع يدوي مؤكد"}</td>
                      <td>
                        {sub.status !== "cancelled" ? (
                          <button
                            type="button"
                            disabled={busy === sub.id}
                            className="btn btn-ghost px-3 text-sm disabled:opacity-60"
                            onClick={() => {
                              if (window.confirm(`إلغاء اشتراك ${sub.subject_name} فورًا ووقف الاستحقاق؟`)) {
                                void run(sub.id, { action: "cancel_subscription", subscription_id: sub.id }, "اتلغى الاشتراك.");
                              }
                            }}
                          >
                            إلغاء
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">لسه مفيش اشتراكات مسجلة في نظام الفوترة.</p>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">الخطط القابلة للإدارة</h2>
        <p className="text-sm text-ink-muted">
          السعر والمدة والمزايا والتفعيل من هنا. كود الباقة مربوط بحدود الفرض الحالي
          ({BILLING_CODES.teacher.join(" / ")} للمدرس، {BILLING_CODES.student.join(" / ")} للطالب)
          فالحدود ما بتتكسرش، وتقدر تعمل مدد مختلفة لنفس الكود.
        </p>
        <ul className="divide-y divide-line">
          {props.plans.map((plan) => {
            const key = plan.id ?? `${plan.audience}-${plan.code}-${plan.duration_days}`;
            const editing = editingPlan === key;
            return (
              <li key={key} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {plan.name} ({plan.audience === "teacher" ? "مدرس" : "طالب"} · {plan.code})
                  </span>
                  <span className="text-ink-muted">
                    {planPriceLabel(plan)} · {plan.is_active ? "شغالة" : "مقفولة"}
                  </span>
                </div>
                {editing ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="space-y-1 font-bold text-ink">
                      الاسم
                      <input className="input" value={planDraft.name ?? plan.name}
                        onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold text-ink">
                      السعر (جنيه)
                      <input className="input" type="number" min="0" value={planDraft.price ?? String(plan.price_amount)}
                        onChange={(e) => setPlanDraft({ ...planDraft, price: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold text-ink">
                      المدة (يوم)
                      <input className="input" type="number" min="1" max="1095" value={planDraft.days ?? String(plan.duration_days)}
                        onChange={(e) => setPlanDraft({ ...planDraft, days: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold text-ink sm:col-span-3">
                      المزايا (سطر لكل ميزة)
                      <textarea className="input" rows={3} value={planDraft.features ?? plan.features.join("\n")}
                        onChange={(e) => setPlanDraft({ ...planDraft, features: e.target.value })} />
                    </label>
                    <label className="flex items-center gap-2 font-bold text-ink">
                      <input type="checkbox" checked={(planDraft.active ?? String(plan.is_active)) === "true"}
                        onChange={(e) => setPlanDraft({ ...planDraft, active: String(e.target.checked) })} />
                      شغالة
                    </label>
                    <label className="flex items-center gap-2 font-bold text-ink">
                      <input type="checkbox" checked={(planDraft.onRequest ?? String(plan.price_on_request)) === "true"}
                        onChange={(e) => setPlanDraft({ ...planDraft, onRequest: String(e.target.checked) })} />
                      السعر بالاتفاق
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy === key}
                        className="btn btn-primary px-4 disabled:opacity-60"
                        onClick={() =>
                          void run(
                            key,
                            {
                              action: "save_plan",
                              id: plan.id ?? undefined,
                              audience: plan.audience,
                              code: plan.code,
                              name: planDraft.name ?? plan.name,
                              description: plan.description ?? undefined,
                              price_amount: Number(planDraft.price ?? plan.price_amount),
                              duration_days: Number(planDraft.days ?? plan.duration_days),
                              price_on_request: (planDraft.onRequest ?? String(plan.price_on_request)) === "true",
                              features: (planDraft.features ?? plan.features.join("\n"))
                                .split("\n").map((line) => line.trim()).filter(Boolean),
                              is_active: (planDraft.active ?? String(plan.is_active)) === "true",
                              is_public: plan.is_public,
                              sort_order: plan.sort_order,
                            },
                            "اتحفظت الخطة."
                          ).then(() => setEditingPlan(null))
                        }
                      >
                        حفظ
                      </button>
                      <button type="button" className="btn btn-ghost px-3" onClick={() => setEditingPlan(null)}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary px-3 text-sm"
                    onClick={() => {
                      setEditingPlan(key);
                      setPlanDraft({});
                    }}
                  >
                    تعديل
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">بيانات استلام التحويل اليدوي</h2>
        <p className="text-sm text-ink-muted">
          بتتعرض للمستخدم المسجل بس في صفحة اشتراكه لو كتبتها. سيبها فاضية لو الاتفاق كله على واتساب.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PAYMENT_DETAIL_FIELDS.map((field) => (
            <label key={field.key} className="space-y-1 text-sm font-bold text-ink">
              {field.label}
              <input
                className="input"
                value={details[field.key] ?? ""}
                onChange={(event) => setDetails({ ...details, [field.key]: event.target.value })}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={busy === "details"}
          className="btn btn-primary px-4 disabled:opacity-60"
          onClick={() =>
            void run("details", { action: "save_payment_details", details }, "اتحفظت بيانات الاستلام.")
          }
        >
          حفظ بيانات الاستلام
        </button>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">أحدث الفواتير والطلبات</h2>
        {props.recentInvoices.length ? (
          <div className="table-wrap">
            <table className="table-clean">
              <thead>
                <tr><th>الرقم</th><th>الحساب</th><th>الخطة</th><th>المبلغ</th><th>الحالة</th><th>الطريقة</th><th>التاريخ</th></tr>
              </thead>
              <tbody>
                {props.recentInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="tabular-nums font-bold text-ink">{invoice.invoice_number}</td>
                    <td>{invoice.subject_name}</td>
                    <td>{invoice.plan_name}</td>
                    <td className="tabular-nums">{invoice.amount > 0 ? formatEGP(invoice.amount) : "—"}</td>
                    <td>{INVOICE_STATUS_LABELS[invoice.status]}</td>
                    <td>{METHOD_LABELS[invoice.method] ?? invoice.method}</td>
                    <td className="tabular-nums">{formatDateAr(invoice.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">لسه مفيش فواتير مسجلة.</p>
        )}
      </section>
    </div>
  );
}
