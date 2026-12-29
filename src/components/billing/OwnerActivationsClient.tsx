"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { planPriceLabel, type BillingPlan } from "@/lib/billing";
import { SUPPORT_PHONE_DISPLAY } from "@/lib/wa-link";
import { formatDateAr, formatEGP } from "@/lib/utils";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

export interface ActivationPerson {
  id: string;
  audience: "teacher" | "student";
  name: string;
  phone: string | null;
  detail: string | null;
  status: "active" | "trial" | "expired" | "free" | "suspended" | "none";
  statusLabel: string;
  planLabel: string | null;
  endsAt: string | null;
  pendingInvoices: number;
}

interface Props {
  people: ActivationPerson[];
  plans: BillingPlan[];
}

const STATUS_FILTERS = [
  { value: "all", label: "كل الحالات" },
  { value: "active", label: "مفعّل" },
  { value: "pending", label: "عنده طلب معلّق" },
  { value: "expired", label: "منتهي" },
  { value: "trial", label: "تجريبي" },
  { value: "free", label: "مجاني/غير مفعّل" },
  { value: "suspended", label: "موقوف" },
] as const;

/**
 * قسم «التفعيلات»: كل المدرسين والطلاب منظمين في مكان واحد — بحث
 * وفلترة، اختيار الشخص والباقة والمدة، وتفعيل يدوي بعد تأكيد استلام
 * الدفع على واتساب المنصة. الفاتورة والسجل من مسار الفوترة نفسه.
 */
export default function OwnerActivationsClient(props: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [audience, setAudience] = useState<"all" | "teacher" | "student">("all");
  const [status, setStatus] = useState<string>("all");
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [planId, setPlanId] = useState("");
  const [duration, setDuration] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [paidConfirmed, setPaidConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState(
    () => `manual-activate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return props.people.filter((person) => {
      if (audience !== "all" && person.audience !== audience) return false;
      if (status === "pending") {
        if (person.pendingInvoices === 0) return false;
      } else if (status === "free") {
        if (person.status !== "free" && person.status !== "none") return false;
      } else if (status !== "all" && person.status !== status) return false;
      if (!q) return true;
      return [person.name, person.phone ?? "", person.detail ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [props.people, query, audience, status]);

  const selected =
    props.people.find((person) => `${person.audience}:${person.id}` === selectedKey) ?? null;
  const plans = selected
    ? props.plans.filter((plan) => plan.audience === selected.audience && plan.id)
    : [];
  const plan = plans.find((item) => item.id === planId) ?? null;

  function choose(person: ActivationPerson) {
    setSelectedKey(`${person.audience}:${person.id}`);
    setPlanId("");
    setDuration("");
    setAmount("");
    setPaidConfirmed(false);
    setMessage(null);
  }

  async function activate() {
    if (!selected || !plan?.id || !paidConfirmed) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual_activate",
          audience: selected.audience,
          subject_id: selected.id,
          plan_id: plan.id,
          duration_days: duration ? Number(duration) : undefined,
          amount_received: amount ? Number(amount) : undefined,
          note: note.trim() || undefined,
          idempotency_key: attemptKey,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(data.error ?? "التفعيل فشل. جرّب تاني.");
        return;
      }
      setMessage(
        `اتفعّلت باقة ${plan.name} لـ${selected.name}، واتسجلت فاتورة ${data.invoice?.invoice_number ?? ""} بمبلغ ${formatEGP(Number(data.invoice?.amount || 0))}.`
      );
      setAttemptKey(`manual-activate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      setPaidConfirmed(false);
      router.refresh();
    } catch {
      setMessage("الاتصال وقع. جرّب تاني — نفس المحاولة مش هتتفعّل مرتين.");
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

      <SectionCard
        title="اختار المدرس أو الطالب وفعّل باقته"
        subtitle={`كل المدرسين والطلاب منظمين هنا. التفعيل بعد تأكيد استلام الدفع على واتساب المنصة ${SUPPORT_PHONE_DISPLAY}، وبيتسجل بفاتورة وسجل.`}
        icon="wallet"
        tone="teal"
        bodyClassName="space-y-4 p-4 sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">
            بحث بالاسم أو الهاتف
            <input
              className="nz-x-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث…"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            النوع
            <select
              className="nz-x-input"
              value={audience}
              onChange={(event) => setAudience(event.target.value as typeof audience)}
            >
              <option value="all">مدرسون وطلاب</option>
              <option value="teacher">مدرسون بس</option>
              <option value="student">طلاب بس</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            الحالة
            <select
              className="nz-x-input"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              {STATUS_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="text-sm nz-x-muted">
          ظاهر {filtered.length} من {props.people.length} — مدرسون{" "}
          {props.people.filter((p) => p.audience === "teacher").length} وطلاب{" "}
          {props.people.filter((p) => p.audience === "student").length}.
        </p>

        {filtered.length ? (
          <ul className="divide-y nz-x-divide">
            {filtered.slice(0, 200).map((person) => {
              const key = `${person.audience}:${person.id}`;
              const isSelected = key === selectedKey;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => choose(person)}
                    aria-pressed={isSelected}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 px-2 py-3 text-start ${
                      isSelected ? "rounded-xl bg-teal-50 font-bold" : ""
                    }`}
                  >
                    <span>
                      <span className="font-semibold nz-x-ink">{person.name}</span>
                      <span className="nz-x-muted">
                        {" "}
                        · {person.audience === "teacher" ? "مدرس" : "طالب"}
                        {person.detail ? ` · ${person.detail}` : ""}
                        {person.phone ? ` · ${person.phone}` : ""}
                      </span>
                      <span className="block text-sm nz-x-muted">
                        {person.planLabel ? `الباقة: ${person.planLabel}` : "من غير باقة مدفوعة"}
                        {person.endsAt ? ` · ينتهي ${formatDateAr(person.endsAt)}` : ""}
                        {person.pendingInvoices
                          ? ` · ${person.pendingInvoices} طلب تفعيل معلّق`
                          : ""}
                      </span>
                    </span>
                    <StatusPill
                      tone={
                        person.status === "active"
                          ? "success"
                          : person.status === "suspended" || person.status === "expired"
                            ? "danger"
                            : "amber"
                      }
                    >
                      {person.statusLabel}
                    </StatusPill>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon="search" title="مفيش حد مطابق" body="غيّر البحث أو الفلاتر." />
        )}
        {filtered.length > 200 ? (
          <p className="text-sm nz-x-muted">معروض أول 200 — ضيّق البحث عشان توصل للي عاوزه.</p>
        ) : null}
      </SectionCard>

      {selected ? (
        <SectionCard
          title={`تفعيل باقة ${selected.name}`}
          subtitle={`${selected.audience === "teacher" ? "مدرس" : "طالب"} · الحالة الحالية: ${selected.statusLabel}${selected.planLabel ? ` · ${selected.planLabel}` : ""}`}
          icon="gift"
          tone="violet"
          bodyClassName="space-y-4 p-4 sm:p-5"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              الباقة
              <select
                className="nz-x-input"
                value={planId}
                onChange={(event) => {
                  setPlanId(event.target.value);
                  const next = plans.find((item) => item.id === event.target.value);
                  setDuration(next ? String(next.duration_days) : "");
                  setAmount("");
                }}
              >
                <option value="">اختار الباقة</option>
                {plans.map((item) => (
                  <option key={item.id} value={item.id ?? ""}>
                    {item.name} — {planPriceLabel(item)} · {item.duration_days} يوم
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              المدة بالأيام
              <input
                className="nz-x-input"
                type="number"
                min={1}
                max={1095}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder={plan ? String(plan.duration_days) : "مدة الباقة"}
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              المبلغ المستلم فعليًا (اختياري)
              <input
                className="nz-x-input"
                type="number"
                min={0}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder={
                  plan
                    ? `سيبه فاضي فيتسجل بسعر الباقة ${planPriceLabel(plan)}`
                    : "سيبه فاضي فيتسجل بسعر الباقة"
                }
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              ملحوظة (اختياري)
              <input
                className="nz-x-input"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="مرجع التحويل أو الاتفاق…"
              />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="mt-1"
              checked={paidConfirmed}
              onChange={(event) => setPaidConfirmed(event.target.checked)}
            />
            <span>
              أكدت استلام الدفع على واتساب المنصة {SUPPORT_PHONE_DISPLAY}، وفعّل الباقة
              وسجّلها فاتورة مدفوعة.
            </span>
          </label>
          <button
            type="button"
            className="nz-x-btn"
            disabled={!plan || !paidConfirmed || busy}
            onClick={() => void activate()}
          >
            {busy ? "بيتفعّل…" : `فعّل باقة ${selected.name} دلوقتي`}
          </button>
        </SectionCard>
      ) : null}
    </div>
  );
}
