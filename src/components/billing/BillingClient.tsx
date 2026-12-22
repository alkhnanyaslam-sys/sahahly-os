"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import {
  INVOICE_STATUS_LABELS,
  METHOD_LABELS,
  PAYMENT_DETAIL_FIELDS,
  SUBSCRIPTION_STATUS_LABELS,
  daysLeft,
  effectiveSubscriptionStatus,
  hasPaymentDetails,
  planPriceLabel,
  purchasable,
  type BillingInvoice,
  type BillingPlan,
  type BillingSubscription,
  type PaymentDetails,
} from "@/lib/billing";
import { formatDateAr, formatEGP } from "@/lib/utils";

interface Props {
  audience: "teacher" | "student";
  currentPlanLabel: string;
  plans: BillingPlan[];
  plansFromDb: boolean;
  subscription: BillingSubscription | null;
  invoices: BillingInvoice[];
  paymentDetails: PaymentDetails;
  whatsappFallbackHref: string;
}

/**
 * واجهة التفعيل عبر واتساب: اختيار خطة بيسجّل طلب تفعيل في النظام الأول،
 * وبعدين بيفتح واتساب المنصة برسالة جاهزة فيها رقم الطلب. التفعيل الفعلي
 * بعد اعتماد المالك من لوحته — مفيش دفع على الموقع.
 */
export default function BillingClient(props: Props) {
  const router = useRouter();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ number: string; href: string } | null>(null);
  const [busyInvoice, setBusyInvoice] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState("");

  // كود مدرس وصل من رابط/QR الإحالة بيتملى لوحده، والطالب يقدر يعدّله.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("nz_ref");
      if (saved) setPromoCode(saved);
    } catch {
      // تخزين محلي مقفول — الخانة اليدوية شغالة.
    }
  }, []);

  const subStatus = effectiveSubscriptionStatus(props.subscription);
  const remaining = daysLeft(props.subscription?.ends_at ?? null);
  const showDetails = hasPaymentDetails(props.paymentDetails);

  async function requestActivation(plan: BillingPlan) {
    if (!plan.id) return;
    setBusyPlan(plan.id);
    setError(null);
    try {
      const response = await fetch("/api/billing/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: plan.id,
          method: "whatsapp",
          idempotency_key: `${plan.id}-${Date.now()}`,
          promo_code: props.audience === "student" && promoCode.trim() ? promoCode.trim() : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "مقدرناش نسجّل طلب التفعيل. جرّب تاني.");
        return;
      }
      setCreated({ number: data.invoice.invoice_number, href: data.whatsapp_href });
      window.open(data.whatsapp_href, "_blank", "noopener,noreferrer");
      router.refresh();
    } catch {
      setError("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusyPlan(null);
    }
  }

  async function uploadProof(invoiceId: string, file: File) {
    setBusyInvoice(invoiceId);
    setError(null);
    try {
      const form = new FormData();
      form.set("invoice_id", invoiceId);
      form.set("file", file);
      const response = await fetch("/api/billing/proof", { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setError(data.error ?? "مقدرناش نرفع الإثبات.");
      else router.refresh();
    } catch {
      setError("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusyInvoice(null);
    }
  }

  async function cancelRequest(invoiceId: string) {
    if (!window.confirm("تلغي طلب التفعيل ده؟")) return;
    setBusyInvoice(invoiceId);
    setError(null);
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice_id: invoiceId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setError(data.error ?? "مقدرناش نلغي الطلب.");
      else router.refresh();
    } catch {
      setError("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusyInvoice(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-2 p-5">
        <h2 className="text-lg font-extrabold text-ink">اشتراكك الحالي</h2>
        <p className="text-sm text-ink-soft">
          الباقة الحالية: <strong className="text-ink">{props.currentPlanLabel}</strong>
          {subStatus !== "none" ? (
            <>
              {" "}· حالة الاشتراك:{" "}
              <strong className="text-ink">{SUBSCRIPTION_STATUS_LABELS[subStatus]}</strong>
            </>
          ) : null}
          {props.subscription?.ends_at ? (
            <>
              {" "}· ينتهي في {formatDateAr(props.subscription.ends_at)}
              {remaining !== null && remaining > 0 ? ` (باقي ${remaining} يوم)` : null}
            </>
          ) : null}
        </p>
        <p className="text-sm leading-7 text-ink-muted">
          التفعيل كله عن طريق واتساب المنصة: اختار الباقة، الطلب هيتسجل عندنا برقم، وهيفتح واتساب
          برسالة جاهزة فيها بيانات حسابك والباقة ورقم الطلب. بعد الاتفاق والدفع بره الموقع، الإدارة
          بتعتمد الطلب وبتتفعّل باقتك على طول. مفيش دفع على الموقع ومفيش بيانات كارت.
        </p>
        {error ? (
          <p role="alert" className="alert-warning px-3 py-2 text-sm font-semibold">{error}</p>
        ) : null}
        {created ? (
          <p className="alert-info px-3 py-2 text-sm">
            اتسجل طلب التفعيل <strong className="tabular-nums">{created.number}</strong> وهو بانتظار
            اعتماد الإدارة.{" "}
            <a href={created.href} target="_blank" rel="noopener noreferrer" className="font-bold underline">
              افتح واتساب المنصة
            </a>{" "}
            لو ما فتحش لوحده.
          </p>
        ) : null}
      </section>

      {props.audience === "student" ? (
        <section className="card space-y-2 p-5">
          <label htmlFor="promo-code" className="text-sm font-extrabold text-ink">
            كود خصم المدرس (اختياري)
          </label>
          <input
            id="promo-code"
            value={promoCode}
            onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
            placeholder="NZM-XXXXXX"
            dir="ltr"
            className="input max-w-xs text-left"
            autoComplete="off"
          />
          <p className="text-sm text-ink-muted">
            لو جاي من مدرسك، اكتب الكود هنا قبل ما تطلب التفعيل عشان الخصم يتحسب على طلبك.
          </p>
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-3">
        {props.plans.map((plan) => (
          <article key={`${plan.code}-${plan.duration_days}`} className="card flex flex-col space-y-3 p-5">
            <div>
              <h3 className="font-extrabold text-ink">{plan.name}</h3>
              {plan.description ? <p className="mt-1 text-sm text-ink-muted">{plan.description}</p> : null}
            </div>
            <p className="text-xl font-extrabold text-ink">{planPriceLabel(plan)}</p>
            {plan.features.length ? (
              <ul className="list-inside list-disc space-y-1 text-sm text-ink-muted">
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            ) : null}
            <div className="mt-auto pt-2">
              {purchasable(plan) && plan.id ? (
                <button
                  type="button"
                  disabled={busyPlan === plan.id}
                  onClick={() => requestActivation(plan)}
                  className="btn w-full bg-whatsapp px-4 font-bold text-white hover:bg-whatsapp-hover disabled:opacity-60"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden />
                  {busyPlan === plan.id ? "بيتسجل الطلب…" : "اطلب التفعيل على واتساب"}
                </button>
              ) : plan.price_on_request || plan.price_amount === 0 ? (
                <a
                  href={props.whatsappFallbackHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary w-full px-4 font-bold"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden />
                  كلّمنا على واتساب
                </a>
              ) : (
                <p className="text-sm text-ink-muted">طلب التفعيل من الموقع بيجهز — كلّمنا على واتساب دلوقتي.</p>
              )}
            </div>
          </article>
        ))}
      </section>

      {showDetails ? (
        <section className="card space-y-2 p-5">
          <h2 className="text-lg font-extrabold text-ink">بيانات التحويل اليدوي</h2>
          <p className="text-sm text-ink-muted">
            لو اتفقت معانا على واتساب تحوّل بنفسك، دي بيانات الاستلام. ابعت إثبات التحويل على واتساب
            أو ارفعه على طلبك تحت، والإدارة هتأكد وتفعّل.
          </p>
          <dl className="space-y-1 text-sm">
            {PAYMENT_DETAIL_FIELDS.filter((field) => props.paymentDetails[field.key]?.trim()).map((field) => (
              <div key={field.key} className="flex flex-wrap gap-x-2">
                <dt className="font-bold text-ink">{field.label}:</dt>
                <dd className="text-ink-soft" dir="auto">{props.paymentDetails[field.key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className="card space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-ink">طلبات التفعيل والفواتير</h2>
        {props.invoices.length ? (
          <ul className="divide-y divide-line">
            {props.invoices.map((invoice) => (
              <li key={invoice.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {invoice.plan_name} · <span className="tabular-nums">{invoice.invoice_number}</span>
                  </span>
                  <span className="badge badge-quiet">{INVOICE_STATUS_LABELS[invoice.status]}</span>
                </div>
                <p className="text-ink-muted">
                  {invoice.amount > 0 ? formatEGP(invoice.amount) : "منح من الإدارة"} ·{" "}
                  {METHOD_LABELS[invoice.method] ?? invoice.method} · اتسجل {formatDateAr(invoice.created_at)}
                  {invoice.period_ends_at ? ` · الفترة لحد ${formatDateAr(invoice.period_ends_at)}` : null}
                  {invoice.proof_uploaded_at ? " · الإثبات مرفوع" : null}
                </p>
                {invoice.review_note ? (
                  <p className="text-ink-soft">ملاحظة الإدارة: {invoice.review_note}</p>
                ) : null}
                {invoice.status === "pending" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn btn-secondary cursor-pointer px-3 text-sm">
                      {busyInvoice === invoice.id ? "بيترفع…" : "ارفع إثبات التحويل (اختياري)"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        disabled={busyInvoice === invoice.id}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadProof(invoice.id, file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyInvoice === invoice.id}
                      onClick={() => cancelRequest(invoice.id)}
                      className="btn btn-ghost px-3 text-sm"
                    >
                      إلغاء الطلب
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">لسه مفيش طلبات تفعيل على حسابك.</p>
        )}
      </section>
    </div>
  );
}
