"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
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
import { FREE_PLAN_SENTENCE, visibleActivationPlans } from "@/lib/free-plan-core";
import {
  billingAttemptScope,
  clearStableIdempotencyKey,
  stableIdempotencyKey,
} from "@/lib/stable-idempotency";
import { DemoIcon } from "@/components/DemoIcon";
import { studentLimitsSentence, teacherLimitsSentence, type StudentPlanId, type TeacherPlanId } from "@/lib/plan-limits";
import { planKeyForPlan } from "@/lib/growth";
import { proVideoWhatsAppHref } from "@/lib/wa-link";

/** سعر نهائي لباقة بكود مدرس بعينه، من تحقق الخادم (بلا عمولة). */
interface PromoPrice {
  plan_key: string;
  list_amount: number;
  discount_amount: number;
  final_amount: number;
  customized: boolean;
}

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
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; prices: PromoPrice[] } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);

  async function applyPromo(raw: string) {
    const code = raw.trim().toUpperCase();
    if (!code) {
      setPromoError("اكتب الكود الأول.");
      return;
    }
    setPromoBusy(true);
    setPromoError(null);
    try {
      const response = await fetch("/api/billing/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promo_code: code }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAppliedPromo(null);
        // الخصم خلص (أول دفع عدى أو طلب معلّق بالبرومو): امسح الكود
        // المحفوظ عشان ما يتملى تلقائيًا في كل تجديد بعد كده.
        if (data.reason === "already_paid" || data.reason === "pending_promo") {
          try {
            window.localStorage.removeItem("nz_ref");
          } catch {
            // تخزين محلي مقفول — الفحص الخادمي هو الحارس أصلًا.
          }
          setPromoCode("");
        }
        setPromoError(data.error ?? "الكود ده مش صحيح أو مش شغال. السعر زي ما هو.");
        return;
      }
      setPromoCode(data.code);
      setAppliedPromo({ code: data.code, prices: Array.isArray(data.prices) ? data.prices : [] });
    } catch {
      setAppliedPromo(null);
      setPromoError("الاتصال وقع. جرّب تاني، والسعر زي ما هو.");
    } finally {
      setPromoBusy(false);
    }
  }

  // خصم البرومو مرة واحدة على أول دفع بس: لو الطالب دفع فعليًا قبل كده
  // أو عنده طلب معلّق شايل برومو، الخانة بتختفي والكود المحفوظ بيتمسح.
  // الفحص الخادمي في التحقق وتسجيل الطلب هو الحارس النهائي.
  const promoUsed =
    props.audience === "student" &&
    props.invoices.some(
      (invoice) =>
        (invoice.status === "paid" && invoice.amount > 0) ||
        (invoice.status === "pending" && Boolean(invoice.promo_code))
    );

  // كود مدرس وصل من رابط الإحالة بيتملى ويتطبق لوحده وقت أول دفع بس.
  useEffect(() => {
    if (props.audience !== "student") return;
    try {
      if (promoUsed) {
        window.localStorage.removeItem("nz_ref");
        return;
      }
      const saved = window.localStorage.getItem("nz_ref");
      if (saved) {
        setPromoCode(saved.toUpperCase());
        void applyPromo(saved);
      }
    } catch {
      // تخزين محلي مقفول — الخانة اليدوية شغالة.
    }
    // مرة واحدة عند فتح صفحة التفعيل.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // المجانية اتفعلت مرة واحدة عند إنشاء الحساب، فلا تظهر تاني كخيار تفعيل/شراء.
  const visiblePlans = visibleActivationPlans(props.plans, true);
  // سعر برومو الكود المطبق لهذه الباقة تحديدًا (مخصص لصاحب الكود أو
  // افتراضي) — بيحل محل سعر البرومو العالمي فور تطبيق الكود.
  const promoFinalFor = (plan: BillingPlan): number | null => {
    if (!appliedPromo) return null;
    const key = planKeyForPlan(plan.code, plan.duration_days);
    const price = appliedPromo.prices.find((item) => item.plan_key === key);
    return price ? price.final_amount : plan.promo_price_amount ?? null;
  };
  const subStatus = effectiveSubscriptionStatus(props.subscription);
  const remaining = daysLeft(props.subscription?.ends_at ?? null);
  const showDetails = hasPaymentDetails(props.paymentDetails);

  async function requestActivation(plan: BillingPlan) {
    if (!plan.id) return;
    if (
      props.audience === "student" &&
      promoCode.trim() &&
      appliedPromo?.code !== promoCode.trim().toUpperCase()
    ) {
      setPromoError("دوس «تطبيق الكود» الأول عشان الخصم يتحسب ويظهر الرقم اللي هتدفعه.");
      return;
    }
    setBusyPlan(plan.id);
    setError(null);
    // المدرس: انتقال مباشر لواتساب بعد تسجيل الطلب، بلا نافذة فارغة
    // قد تُحجب أو تظهر بيضاء على الهاتف/PWA. الطالب يبقى بتبويب جديد.
    const waWindow = props.audience === "student" ? window.open("about:blank", "_blank") : null;
    // مفتاح عدم تكرار ثابت لنفس المحاولة المنطقية (خطة + برومو): إعادة
    // الإرسال بعد وقعة شبكة أو تحديث الصفحة ترجع نفس طلب التفعيل من
    // السيرفر بدل ما تسجّل طلبًا تانيًا. بيتمسح بعد النجاح بس.
    const attemptScope = billingAttemptScope(
      plan.id,
      props.audience === "student" && appliedPromo ? appliedPromo.code : null
    );
    const attemptStorage = (() => {
      try {
        return window.sessionStorage;
      } catch {
        return null;
      }
    })();
    try {
      const response = await fetch("/api/billing/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: plan.id,
          method: "whatsapp",
          idempotency_key: stableIdempotencyKey(attemptStorage, attemptScope, () =>
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `billing-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
          ),
          promo_code: props.audience === "student" && appliedPromo ? appliedPromo.code : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        waWindow?.close();
        setError(data.error ?? "مقدرناش نسجّل طلب التفعيل. جرّب تاني.");
        return;
      }
      clearStableIdempotencyKey(attemptStorage, attemptScope);
      // طلب بالبرومو اتسجل: الكود اتستخدم، فما يتملى تاني في تجديد.
      if (appliedPromo) {
        try {
          window.localStorage.removeItem("nz_ref");
        } catch {
          // تخزين محلي مقفول — الفحص الخادمي هو الحارس أصلًا.
        }
        setAppliedPromo(null);
        setPromoCode("");
      }
      setCreated({ number: data.invoice.invoice_number, href: data.whatsapp_href });
      if (waWindow) {
        waWindow.opener = null;
        waWindow.location.href = data.whatsapp_href;
      } else {
        window.location.href = data.whatsapp_href;
      }
      router.refresh();
    } catch {
      waWindow?.close();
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

  const st = props.audience === "student";
  return (
    <div className={st ? "grid" : "space-y-5"} style={st ? { gap: "1.2rem", display: "flex", flexDirection: "column" } : undefined}>
      <section className={st ? "hero-band blue" : "sidebar-navy overflow-hidden rounded-panel text-white"} aria-label="اشتراكك الحالي" style={st ? { order: 3 } : undefined}>
        <div className={st ? undefined : "space-y-3 p-5 sm:p-6"}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <DemoIcon name="card" size={20} />
              اشتراكك الحالي
            </h2>
            {subStatus !== "none" ? (
              <StatusPill tone={subStatus === "active" ? "success" : "amber"}>
                {SUBSCRIPTION_STATUS_LABELS[subStatus]}
              </StatusPill>
            ) : null}
          </div>
          <p className={st ? undefined : "text-2xl font-extrabold tracking-tight"} style={st ? { fontSize: "1.7rem", fontWeight: 800, margin: ".3rem 0" } : undefined}>{props.currentPlanLabel}</p>
          {props.subscription?.ends_at ? (
            <p className="text-sm text-white/70">
              ينتهي في {formatDateAr(props.subscription.ends_at)}
              {remaining !== null && remaining > 0 ? ` — باقي ${remaining} يوم` : null}
            </p>
          ) : null}
        <p className="text-sm leading-7 text-white/70">{FREE_PLAN_SENTENCE}</p>
        <p className="text-sm leading-7 text-white/70">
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
        </div>
      </section>

      {props.audience === "student" && promoUsed ? (
        <div style={{ order: 2 }}><SectionCard title="خصم البرومو" subtitle="مرة واحدة على أول دفع بس" icon="ticket" tone="teal" bodyClassName="space-y-2 p-4 sm:p-5">
          <p className="text-sm leading-7 text-ink-muted">
            سعر برومو المدرس بيكون على أول دفع بس، فمش هيتطبق على التجديدات
            أو الدفعات اللي بعد كده. الأسعار المعروضة تحت هي اللي هتدفعها.
          </p>
        </SectionCard></div>
      ) : props.audience === "student" ? (
        <div style={{ order: 2 }}><SectionCard title="معاك برومو كود؟" subtitle="اختياري — سعر ثابت مرة واحدة على أول دفع بس لو مدرسك بعتلك كود" icon="ticket" tone="teal" bodyClassName="space-y-2 p-4 sm:p-5">
          <label htmlFor="promo-code" className="sr-only">
            برومو كود المدرس (اختياري)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="promo-code"
              value={promoCode}
              onChange={(event) => {
                setPromoCode(event.target.value.toUpperCase());
                setAppliedPromo(null);
                setPromoError(null);
              }}
              placeholder="NZM-XXXXXX"
              dir="ltr"
              className="input max-w-xs text-left"
              autoComplete="off"
            />
            <button
              type="button"
              disabled={promoBusy || !promoCode.trim()}
              onClick={() => void applyPromo(promoCode)}
              className={st ? "btn teal" : "btn-teal px-4 disabled:opacity-60"}
            >
              {promoBusy ? "بيتحقق…" : "تطبيق الكود"}
            </button>
          </div>
          {promoError ? (
            <p role="alert" className="alert-warning px-3 py-2 text-sm font-semibold">{promoError}</p>
          ) : appliedPromo ? (
            <p role="status" className="alert-info px-3 py-2 text-sm font-semibold">
              اتطبق كود {appliedPromo.code}. الأسعار تحت بقت أسعار كود مدرسك نفسه
              على أول دفعة، وشوف تحت كل باقة الرقم النهائي اللي هتدفعه.
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              لو معاك كود من مدرسك، اكتبه ودوس «تطبيق الكود» قبل ما تطلب التفعيل عشان
              يظهر لك سعر القائمة والرقم النهائي اللي هتدفعه بكود مدرسك نفسه
              (الافتراضي: الذكية 99 والترم 449 والمعسكر 199)، مرة واحدة على أول
              دفع بس ومش بيتكرر على التجديد.
            </p>
          )}
        </SectionCard></div>
      ) : null}

      <section aria-label="الباقات والأسعار" style={st ? { order: 1 } : undefined} className={st ? "grid g3" : "grid items-stretch gap-3 md:grid-cols-3"}>
        {visiblePlans.map((plan) => (
          <article key={`${plan.code}-${plan.duration_days}`} style={st ? { textAlign: "center", ...(plan.code === "smart" && plan.duration_days <= 31 ? { border: "2px solid var(--d-blue)" } : {}), ...(plan.name === props.currentPlanLabel ? { outline: "2px solid var(--d-teal)", outlineOffset: -2 } : {}) } : undefined} className={st ? "card" : `card card-hover flex flex-col space-y-3 p-5 ${plan.name === props.currentPlanLabel ? "border-[var(--primary)] ring-2 ring-[var(--primary-soft)]" : ""}`}>
            {st ? (
              <>
                {plan.code === "smart" && plan.duration_days <= 31 ? (
                  <span className="pill blue">الأكثر اختيارًا</span>
                ) : (
                  <span className="pill grey">خطة</span>
                )}
                <h3 style={{ marginTop: ".6rem" }}>{plan.name}</h3>
                <div className="disp num" style={{ fontSize: "2rem", fontWeight: 800 }}>
                  {promoFinalFor(plan) ?? plan.effective_amount ?? plan.price_amount} <span className="small muted">ج.م</span>
                </div>
                <p className="card-sub" style={{ minHeight: "3rem" }}>
                  {plan.description ??
                    (plan.price_amount === 0
                      ? "بنك أسئلة محدود + هدف يومي"
                      : plan.code === "smart" && plan.duration_days <= 31
                        ? "كل الأقسام + بنك كامل + مساعد مذاكرة"
                        : plan.code === "smart"
                          ? `${plan.duration_days} يوم نشط + المعسكر + أولوية دعم`
                          : plan.code === "camp"
                            ? "مراجعة نهائية مركزة قبل الامتحان"
                            : planPriceLabel(plan))}
                </p>
              </>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-ink">{plan.name}</h3>
                    {plan.name === props.currentPlanLabel ? <StatusPill tone="blue">باقتك الحالية</StatusPill> : null}
                  </div>
                  {plan.description ? <p className="mt-1 text-sm text-ink-muted">{plan.description}</p> : null}
                </div>
                <p className="text-[1.625rem] font-extrabold leading-none tracking-tight tabular-nums text-ink">{planPriceLabel(plan)}</p>
              </>
            )}
            {props.audience === "student" && appliedPromo && promoFinalFor(plan) != null && plan.price_amount > 0 ? (
              <dl className="space-y-1 rounded-control border border-line bg-surface-raised px-3.5 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">سعر القائمة</dt>
                  <dd className="font-semibold tabular-nums text-ink">{formatEGP(plan.price_amount)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">توفير البرومو عن القائمة</dt>
                  <dd className="font-semibold tabular-nums text-ink">
                    −{formatEGP(plan.price_amount - (promoFinalFor(plan) ?? plan.price_amount))}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-line pt-1.5">
                  <dt className="font-extrabold text-ink">اللي هتدفعه بعد الخصم</dt>
                  <dd className="text-base font-extrabold tabular-nums text-ink">
                    {formatEGP(promoFinalFor(plan) ?? plan.price_amount)}
                  </dd>
                </div>
              </dl>
            ) : null}
            {props.audience === "student" && plan.price_amount > 0 ? (
              <p className="text-sm leading-6 text-ink-muted">
                قائمة {formatEGP(plan.price_amount)}
                {plan.founding_offer?.active && plan.launch_price_amount != null ? ` · إطلاق تأسيس ${formatEGP(plan.launch_price_amount)}` : ""}
                {promoFinalFor(plan) != null
                  ? ` · بكود مدرسك أول دفعة ${formatEGP(promoFinalFor(plan) ?? 0)}`
                  : plan.promo_price_amount != null
                    ? ` · بكود مدرس أول دفعة ${formatEGP(plan.promo_price_amount)}`
                    : ""}
                {plan.price_kind === "founding_renewal" ? ` · تجديدك مقفل بسعر التأسيس ${formatEGP(plan.effective_amount ?? plan.launch_price_amount ?? plan.price_amount)}` : ""}
              </p>
            ) : null}
            <p className="text-sm leading-6 text-ink-muted">
              {props.audience === "student"
                ? studentLimitsSentence((plan.code === "camp" ? "camp" : plan.code === "smart" ? "smart" : "free") as StudentPlanId)
                : teacherLimitsSentence((plan.code === "pro" ? "pro" : plan.code === "center" ? "center" : "starter") as TeacherPlanId)}
            </p>
            {plan.features.length ? (
              <ul className="space-y-1.5 text-sm text-ink-soft" style={st ? { display: "inline-block", textAlign: "start" } : undefined}>
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <DemoIcon name="check" size={16} className="mt-1 shrink-0 text-[var(--secondary)]" />
                    <span className="leading-6">{feature}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-auto pt-2">
              {purchasable(plan) && plan.id ? (
                <button
                  type="button"
                  disabled={busyPlan === plan.id}
                  onClick={() => requestActivation(plan)}
                  className={st ? `btn block sm${plan.name === props.currentPlanLabel ? " line" : ""}` : "btn-teal w-full px-4 disabled:opacity-60"}
                >
                  <DemoIcon name="message" className="h-4 w-4" aria-hidden />
                  {busyPlan === plan.id ? "بيتسجل الطلب…" : props.audience === "teacher" && plan.code === "pro" ? "فعّل الاحترافية والفيديو على واتساب" : plan.name === props.currentPlanLabel && st ? "✓ خطتك الحالية" : st ? "فعّل عبر واتساب" : "اطلب التفعيل على واتساب"}
                </button>
              ) : plan.price_on_request || plan.price_amount === 0 ? (
                <a
                  href={props.audience === "teacher" && plan.code === "pro" ? proVideoWhatsAppHref() : props.whatsappFallbackHref}
                  target={st ? "_blank" : undefined}
                  rel={st ? "noopener noreferrer" : undefined}
                  className={st ? "btn line block sm" : "btn btn-secondary relative z-10 w-full px-4 font-bold"}
                >
                  <DemoIcon name="message" className="h-4 w-4" aria-hidden />
                  {props.audience === "teacher" && plan.code === "pro" ? "فعّل الاحترافية والفيديو على واتساب" : "كلّمنا على واتساب"}
                </a>
              ) : (
                <a
                  href={props.audience === "teacher" && plan.code === "pro" ? proVideoWhatsAppHref() : props.whatsappFallbackHref}
                  target={st ? "_blank" : undefined}
                  rel={st ? "noopener noreferrer" : undefined}
                  className={st ? "btn block sm" : "btn btn-secondary relative z-10 w-full px-4 font-bold"}
                >
                  <DemoIcon name="message" className="h-4 w-4" aria-hidden />
                  {props.audience === "teacher" && plan.code === "pro" ? "فعّل الاحترافية والفيديو على واتساب" : st ? "فعّل عبر واتساب" : "كلّمنا على واتساب"}
                </a>
              )}
            </div>
          </article>
        ))}
      </section>

      {showDetails ? (
        <div style={st ? { order: 4 } : undefined}><SectionCard title="بيانات التحويل اليدوي" icon="landmark" tone="violet" bodyClassName="space-y-3 p-4 sm:p-5">
          <p className="text-sm leading-7 text-ink-muted">
            لو اتفقت معانا على واتساب تحوّل بنفسك، دي بيانات الاستلام. ابعت إثبات التحويل على واتساب
            أو ارفعه على طلبك تحت، والإدارة هتأكد وتفعّل.
          </p>
          <dl className="space-y-1 text-sm">
            {PAYMENT_DETAIL_FIELDS.filter((field) => props.paymentDetails[field.key]?.trim()).map((field) => (
              <div key={field.key} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-raised px-3.5 py-2.5">
                <dt className="font-bold text-ink">{field.label}:</dt>
                <dd className="text-ink-soft" dir="auto">{props.paymentDetails[field.key]}</dd>
              </div>
            ))}
          </dl>
        </SectionCard></div>
      ) : null}

      <div style={st ? { order: 5 } : undefined}><SectionCard title="طلبات التفعيل والفواتير" subtitle="كل طلب برقمه وحالته وإثباته" icon="receipt" tone="blue" bodyClassName="p-4 sm:p-5">
        {props.invoices.length ? (
          <ul className="divide-y divide-line">
            {props.invoices.map((invoice) => (
              <li key={invoice.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {invoice.plan_name} · <span className="tabular-nums">{invoice.invoice_number}</span>
                  </span>
                  <StatusPill tone={invoice.status === "paid" ? "success" : invoice.status === "pending" ? "amber" : invoice.status === "rejected" || invoice.status === "cancelled" ? "danger" : "quiet"}>{INVOICE_STATUS_LABELS[invoice.status]}</StatusPill>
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
                    <label className={st ? "btn line sm" : "btn btn-secondary cursor-pointer px-3 text-sm"}>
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
                      className={st ? "btn line sm" : "btn btn-ghost px-3 text-sm"}
                    >
                      إلغاء الطلب
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="receipt" tone="blue" title="لسه مفيش طلبات تفعيل على حسابك" body="أول ما تطلب تفعيل باقة، الطلب والفاتورة يظهروا هنا برقمهم وحالتهم." />
        )}
      </SectionCard></div>
    </div>
  );
}
