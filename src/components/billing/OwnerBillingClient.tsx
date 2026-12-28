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
import { FOUNDING_OFFER, type FoundingOffer } from "@/lib/pricing";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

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
  foundingOffer: FoundingOffer;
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
  const [offerEnabled, setOfferEnabled] = useState(props.foundingOffer.enabled);
  const [offerEnds, setOfferEnds] = useState(props.foundingOffer.endsAt ? props.foundingOffer.endsAt.slice(0, 10) : "");
  const [offerCap, setOfferCap] = useState(props.foundingOffer.studentCap ? String(props.foundingOffer.studentCap) : "");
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
    <div className="space-y-5">
      {message ? (
        <p role="status" className="nz-x-alert info px-3 py-2 text-sm font-semibold">{message}</p>
      ) : null}

      <SectionCard title={`طلبات تفعيل واتساب بانتظار الاعتماد (${props.pending.length})`} subtitle="الاعتماد معناه تأكيد استلام الدفع اليدوي بره الموقع — وساعتها بس الباقة تتفعّل والفاتورة تتسجل مدفوعة" icon="message" tone="teal" bodyClassName="space-y-3 p-4 sm:p-5">
        {props.pending.length ? (
          <ul className="divide-y nz-x-divide">
            {props.pending.map((invoice) => (
              <li key={invoice.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold nz-x-ink">
                    {invoice.subject_name} ({invoice.audience === "teacher" ? "مدرس" : "طالب"}) ·{" "}
                    {invoice.plan_name} · {formatEGP(invoice.amount)}
                  </span>
                  <span className="tabular-nums nz-x-muted">{invoice.invoice_number}</span>
                </div>
                <p className="nz-x-muted">
                  {METHOD_LABELS[invoice.method] ?? invoice.method} · اتسجل {formatDateAr(invoice.created_at)}
                  {invoice.payer_reference ? ` · مرجع الدافع: ${invoice.payer_reference}` : null}
                  {invoice.transfer_reference ? ` · رقم العملية: ${invoice.transfer_reference}` : null}
                  {invoice.note ? ` · ملاحظة: ${invoice.note}` : null}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {invoice.proof_url ? (
                    <a href={invoice.proof_url} target="_blank" rel="noopener noreferrer" className="nz-x-ghost px-3 text-sm">
                      شوف إثبات التحويل
                    </a>
                  ) : (
                    <span className="nz-x-muted">مفيش إثبات مرفوع — التأكيد من محادثة واتساب.</span>
                  )}
                  <input
                    className="nz-x-input max-w-xs"
                    placeholder="ملاحظة (اختياري)"
                    value={notes[invoice.id] ?? ""}
                    onChange={(event) => setNotes({ ...notes, [invoice.id]: event.target.value })}
                  />
                  <button
                    type="button"
                    disabled={busy === invoice.id}
                    className="nz-x-btn px-4 disabled:opacity-60"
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
                    className="nz-x-ghost px-3 disabled:opacity-60"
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
          <EmptyState icon="message" tone="teal" title="مفيش طلبات معلّقة دلوقتي" />
        )}
      </SectionCard>

      <SectionCard title="عرض التأسيس" subtitle={`الحالة: ${props.foundingOffer.active ? "شغال" : "منتهي/مقفول"} · اتحجز ${props.foundingOffer.claimed} من ${props.foundingOffer.studentCap ?? "—"} · المتبقي ${props.foundingOffer.remaining ?? "—"}. بعده سعر القائمة فعلًا، وتجديد ذكية فوج التأسيس مقفل ${FOUNDING_OFFER.foundingRenewalSmart} جنيهًا لمدة ${FOUNDING_OFFER.foundingLockMonths} شهور.`} icon="gift" tone="amber" bodyClassName="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-sm font-bold nz-x-ink">
            <input type="checkbox" checked={offerEnabled} onChange={(e) => setOfferEnabled(e.target.checked)} />
            العرض شغال
          </label>
          <label className="space-y-1 text-sm font-bold nz-x-ink">
            ينتهي في (بتوقيت القاهرة)
            <input className="nz-x-input" type="date" value={offerEnds} onChange={(e) => setOfferEnds(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm font-bold nz-x-ink">
            أول كام طالب مدفوع
            <input className="nz-x-input" type="number" min="1" value={offerCap} onChange={(e) => setOfferCap(e.target.value)} />
          </label>
          <button type="button" disabled={busy === "offer"} className="nz-x-btn px-4 disabled:opacity-60"
            onClick={() => void run("offer", {
              action: "save_founding_offer",
              enabled: offerEnabled,
              ends_at: offerEnds ? new Date(`${offerEnds}T23:59:59+02:00`).toISOString() : null,
              student_cap: offerCap ? Number(offerCap) : null,
            }, "اتحفظ عرض التأسيس وبيسمع في الأسعار فورًا.")}>
            حفظ العرض
          </button>
        </div>
      </SectionCard>

      <SectionCard title="منح أو تمديد إداري" subtitle="منح مباشر من غير دفع — فاتورة صفر «منح من الإدارة» ومش بيتحسب إيراد أبدًا" icon="gift" tone="violet" bodyClassName="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-sm font-bold nz-x-ink">
            النوع
            <select
              className="nz-x-input"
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
          <label className="space-y-1 text-sm font-bold nz-x-ink">
            الحساب
            <select className="nz-x-input" value={grantSubject} onChange={(event) => setGrantSubject(event.target.value)}>
              <option value="">اختار حساب…</option>
              {grantAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-bold nz-x-ink">
            الخطة
            <select className="nz-x-input" value={grantPlan} onChange={(event) => setGrantPlan(event.target.value)}>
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
            className="nz-x-btn px-4 disabled:opacity-60"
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
      </SectionCard>

      <SectionCard title="الاشتراكات" icon="card" tone="blue" bodyClassName="space-y-3 p-4 sm:p-5">
        {props.subscriptions.length ? (
          <div className="nz-x-table-wrap">
            <table className="nz-x-table">
              <thead>
                <tr><th>الحساب</th><th>النوع</th><th>الباقة</th><th>الحالة</th><th>ينتهي في</th><th>المصدر</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {props.subscriptions.map((sub) => {
                  const status = effectiveSubscriptionStatus(sub);
                  return (
                    <tr key={sub.id}>
                      <td className="font-bold nz-x-ink">{sub.subject_name}</td>
                      <td>{sub.audience === "teacher" ? "مدرس" : "طالب"}</td>
                      <td>{sub.plan_code}</td>
                      <td>{status === "none" ? "—" : <StatusPill tone={status === "active" ? "success" : "amber"}>{SUBSCRIPTION_STATUS_LABELS[status]}</StatusPill>}</td>
                      <td className="tabular-nums">{sub.ends_at ? formatDateAr(sub.ends_at) : "بدون نهاية"}</td>
                      <td>{sub.source === "owner_grant" ? "منح إداري" : "دفع يدوي مؤكد"}</td>
                      <td>
                        {sub.status !== "cancelled" ? (
                          <button
                            type="button"
                            disabled={busy === sub.id}
                            className="nz-x-ghost px-3 text-sm disabled:opacity-60"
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
          <EmptyState icon="card" tone="blue" title="لسه مفيش اشتراكات مسجلة في نظام الفوترة" />
        )}
      </SectionCard>

      <SectionCard title="الخطط القابلة للإدارة" icon="layers" tone="violet" bodyClassName="space-y-3 p-4 sm:p-5">
        <p className="text-sm leading-7 nz-x-muted">
          السعر والمدة والمزايا والتفعيل من هنا. كود الباقة مربوط بحدود الفرض الحالي
          ({BILLING_CODES.teacher.join(" / ")} للمدرس، {BILLING_CODES.student.join(" / ")} للطالب)
          فالحدود ما بتتكسرش، وتقدر تعمل مدد مختلفة لنفس الكود.
        </p>
        <ul className="divide-y nz-x-divide">
          {props.plans.map((plan) => {
            const key = plan.id ?? `${plan.audience}-${plan.code}-${plan.duration_days}`;
            const editing = editingPlan === key;
            return (
              <li key={key} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold nz-x-ink">
                    {plan.name} ({plan.audience === "teacher" ? "مدرس" : "طالب"} · {plan.code})
                  </span>
                  <span className="nz-x-muted">
                    قائمة {planPriceLabel(plan)}
                    {plan.launch_price_amount != null ? ` · إطلاق ${formatEGP(plan.launch_price_amount)}` : ""}
                    {plan.promo_price_amount != null ? ` · برومو ${formatEGP(plan.promo_price_amount)}` : ""}
                    {plan.commission_amount != null ? ` · عمولة ${formatEGP(plan.commission_amount)}` : ""}
                    {" "}· {plan.is_active ? "شغالة" : "مقفولة"}
                  </span>
                </div>
                {editing ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="space-y-1 font-bold nz-x-ink">
                      الاسم
                      <input className="nz-x-input" value={planDraft.name ?? plan.name}
                        onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink">
                      السعر (جنيه)
                      <input className="nz-x-input" type="number" min="0" value={planDraft.price ?? String(plan.price_amount)}
                        onChange={(e) => setPlanDraft({ ...planDraft, price: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink">
                      سعر الإطلاق (فاضي = مفيش)
                      <input className="nz-x-input" type="number" min="0" value={planDraft.launch ?? (plan.launch_price_amount == null ? "" : String(plan.launch_price_amount))}
                        onChange={(e) => setPlanDraft({ ...planDraft, launch: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink">
                      سعر برومو أول دفعة
                      <input className="nz-x-input" type="number" min="0" value={planDraft.promo ?? (plan.promo_price_amount == null ? "" : String(plan.promo_price_amount))}
                        onChange={(e) => setPlanDraft({ ...planDraft, promo: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink">
                      عمولة مدرس ثابتة
                      <input className="nz-x-input" type="number" min="0" value={planDraft.commission ?? (plan.commission_amount == null ? "" : String(plan.commission_amount))}
                        onChange={(e) => setPlanDraft({ ...planDraft, commission: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink">
                      المدة (يوم)
                      <input className="nz-x-input" type="number" min="1" max="1095" value={planDraft.days ?? String(plan.duration_days)}
                        onChange={(e) => setPlanDraft({ ...planDraft, days: e.target.value })} />
                    </label>
                    <label className="space-y-1 font-bold nz-x-ink sm:col-span-3">
                      المزايا (سطر لكل ميزة)
                      <textarea className="nz-x-input" rows={3} value={planDraft.features ?? plan.features.join("\n")}
                        onChange={(e) => setPlanDraft({ ...planDraft, features: e.target.value })} />
                    </label>
                    <label className="flex items-center gap-2 font-bold nz-x-ink">
                      <input type="checkbox" checked={(planDraft.active ?? String(plan.is_active)) === "true"}
                        onChange={(e) => setPlanDraft({ ...planDraft, active: String(e.target.checked) })} />
                      شغالة
                    </label>
                    <label className="flex items-center gap-2 font-bold nz-x-ink">
                      <input type="checkbox" checked={(planDraft.onRequest ?? String(plan.price_on_request)) === "true"}
                        onChange={(e) => setPlanDraft({ ...planDraft, onRequest: String(e.target.checked) })} />
                      السعر بالاتفاق
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy === key}
                        className="nz-x-btn px-4 disabled:opacity-60"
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
                              launch_price_amount: (planDraft.launch ?? (plan.launch_price_amount == null ? "" : String(plan.launch_price_amount))) === "" ? null : Number(planDraft.launch ?? plan.launch_price_amount),
                              promo_price_amount: (planDraft.promo ?? (plan.promo_price_amount == null ? "" : String(plan.promo_price_amount))) === "" ? null : Number(planDraft.promo ?? plan.promo_price_amount),
                              commission_amount: (planDraft.commission ?? (plan.commission_amount == null ? "" : String(plan.commission_amount))) === "" ? null : Number(planDraft.commission ?? plan.commission_amount),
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
                      <button type="button" className="nz-x-ghost px-3" onClick={() => setEditingPlan(null)}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="nz-x-ghost px-3 text-sm"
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
      </SectionCard>

      <SectionCard title="بيانات استلام التحويل اليدوي" subtitle="بتتعرض للمستخدم المسجل بس في صفحة اشتراكه — سيبها فاضية لو الاتفاق كله على واتساب" icon="landmark" tone="amber" bodyClassName="space-y-3 p-4 sm:p-5">
        <div className="grid gap-2 sm:grid-cols-2">
          {PAYMENT_DETAIL_FIELDS.map((field) => (
            <label key={field.key} className="space-y-1 text-sm font-bold nz-x-ink">
              {field.label}
              <input
                className="nz-x-input"
                value={details[field.key] ?? ""}
                onChange={(event) => setDetails({ ...details, [field.key]: event.target.value })}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={busy === "details"}
          className="nz-x-btn px-4 disabled:opacity-60"
          onClick={() =>
            void run("details", { action: "save_payment_details", details }, "اتحفظت بيانات الاستلام.")
          }
        >
          حفظ بيانات الاستلام
        </button>
      </SectionCard>

      <SectionCard title="أحدث الفواتير والطلبات" icon="receipt" tone="blue" bodyClassName="space-y-3 p-4 sm:p-5">
        {props.recentInvoices.length ? (
          <div className="nz-x-table-wrap">
            <table className="nz-x-table">
              <thead>
                <tr><th>الرقم</th><th>الحساب</th><th>الخطة</th><th>المبلغ</th><th>الحالة</th><th>الطريقة</th><th>التاريخ</th></tr>
              </thead>
              <tbody>
                {props.recentInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="tabular-nums font-bold nz-x-ink">{invoice.invoice_number}</td>
                    <td>{invoice.subject_name}</td>
                    <td>{invoice.plan_name}</td>
                    <td className="tabular-nums">{invoice.amount > 0 ? formatEGP(invoice.amount) : "—"}</td>
                    <td><StatusPill tone={invoice.status === "paid" ? "success" : invoice.status === "pending" ? "amber" : "danger"}>{INVOICE_STATUS_LABELS[invoice.status]}</StatusPill></td>
                    <td>{METHOD_LABELS[invoice.method] ?? invoice.method}</td>
                    <td className="tabular-nums">{formatDateAr(invoice.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="receipt" tone="blue" title="لسه مفيش فواتير مسجلة" />
        )}
      </SectionCard>
    </div>
  );
}
