"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  PROMO_PLAN_KEYS,
  PROMO_PLAN_LABELS,
  resolvePromoTerms,
  type PromoPlanKey,
  type PromoPlanSetting,
  type PromoValueKind,
} from "@/lib/growth";

export interface PromoPlanDefault {
  plan_key: PromoPlanKey;
  code: string;
  duration_days: number;
  list_amount: number;
  promo_price_amount: number | null;
  commission_amount: number | null;
}

interface Props {
  teacherId: string;
  code: string | null;
  isActive: boolean;
  validFrom: string | null;
  validUntil: string | null;
  usageLimit: number | null;
  usageCount: number;
  settings: PromoPlanSetting[];
  defaults: PromoPlanDefault[];
}

interface PlanForm {
  customized: boolean;
  discountKind: PromoValueKind;
  discountValue: string;
  commissionKind: PromoValueKind;
  commissionValue: string;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * بطاقة إعدادات برومو مدرس بعينه — مالك المنصة فقط، والمدرس ضمني
 * من صفحة تفاصيله. باقة بلا تخصيص تفضل على الافتراضي العالمي
 * (99/449/199 وعمولة 20/60/40 من billing_plans)، والتخصيص نسبة
 * أو مبلغ للخصم والعمولة لكل باقة، مع تفعيل/إيقاف ونافذة وحد.
 */
export default function TeacherPromoSettings(props: Props) {
  const router = useRouter();
  const [isActive, setIsActive] = useState(props.isActive);
  const [validFrom, setValidFrom] = useState(toLocalInput(props.validFrom));
  const [validUntil, setValidUntil] = useState(toLocalInput(props.validUntil));
  const [usageLimit, setUsageLimit] = useState(
    props.usageLimit == null ? "" : String(props.usageLimit)
  );
  const [plans, setPlans] = useState<Record<PromoPlanKey, PlanForm>>(() => {
    const initial = {} as Record<PromoPlanKey, PlanForm>;
    for (const key of PROMO_PLAN_KEYS) {
      const setting = props.settings.find((item) => item.plan_key === key);
      initial[key] = setting
        ? {
            customized: true,
            discountKind: setting.discount_kind,
            discountValue: String(setting.discount_value),
            commissionKind: setting.commission_kind,
            commissionValue: String(setting.commission_value),
          }
        : {
            customized: false,
            discountKind: "percent",
            discountValue: "",
            commissionKind: "percent",
            commissionValue: "",
          };
    }
    return initial;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const setPlan = (key: PromoPlanKey, patch: Partial<PlanForm>) =>
    setPlans((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  async function save() {
    setError(null);
    setDone(null);
    const payloadPlans: Record<string, unknown> = {};
    for (const key of PROMO_PLAN_KEYS) {
      const form = plans[key];
      if (!form.customized) {
        payloadPlans[key] = null;
        continue;
      }
      const discountValue = Number(form.discountValue);
      const commissionValue = Number(form.commissionValue);
      const invalid = (kind: PromoValueKind, value: number) =>
        !Number.isFinite(value) || value < 0 || (kind === "percent" && value > 100);
      if (invalid(form.discountKind, discountValue) || invalid(form.commissionKind, commissionValue)) {
        setError(`قيم ${PROMO_PLAN_LABELS[key]} مش مظبوطة: النسبة بين 0 و100 والمبلغ غير سالب، والصفر مسموح ومقصود.`);
        return;
      }
      payloadPlans[key] = {
        discount_kind: form.discountKind,
        discount_value: discountValue,
        commission_kind: form.commissionKind,
        commission_value: commissionValue,
      };
    }
    const limit = usageLimit.trim() === "" ? null : Number(usageLimit);
    if (limit != null && (!Number.isInteger(limit) || limit <= 0)) {
      setError("حد الاستخدام لازم يكون عددًا صحيحًا أكبر من صفر أو فاضيًا بلا حد.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/owner/teachers/${props.teacherId}/promo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_active: isActive,
          valid_from: fromLocalInput(validFrom),
          valid_until: fromLocalInput(validUntil),
          usage_limit: limit,
          plans: payloadPlans,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "مقدرناش نحفظ إعدادات البرومو.");
        return;
      }
      setDone("اتحفظت إعدادات برومو المدرس ✓");
      router.refresh();
    } catch {
      setError("الاتصال وقع. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="nz-x-card nz-x-mb">
      <h2 className="text-lg font-extrabold nz-x-ink">إعدادات برومو المدرس</h2>
      <p className="text-sm nz-x-muted">
        {props.code ? (
          <>الكود <code dir="ltr" className="font-bold">{props.code}</code> · </>
        ) : (
          "الكود هيتنشأ عند أول حفظ أو أول فتح المدرس لإعداداته · "
        )}
        الاستخدام الحالي {props.usageCount} (مدفوع + معلّق). باقة بلا تخصيص تفضل
        على الافتراضي العالمي، وصفر العمولة المخصص مقصود ويُحترم.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center gap-2 text-sm font-bold nz-x-ink">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          الكود مفعّل
        </label>
        <label className="block">
          <span className="nz-x-label">يبدأ من (اختياري)</span>
          <input
            className="nz-x-input"
            type="datetime-local"
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="nz-x-label">ينتهي في (اختياري)</span>
          <input
            className="nz-x-input"
            type="datetime-local"
            value={validUntil}
            onChange={(event) => setValidUntil(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="nz-x-label">حد الاستخدام (فاضي = بلا حد)</span>
          <input
            className="nz-x-input"
            type="number"
            min={1}
            step={1}
            value={usageLimit}
            onChange={(event) => setUsageLimit(event.target.value)}
          />
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {PROMO_PLAN_KEYS.map((key) => {
          const form = plans[key];
          const fallback = props.defaults.find((item) => item.plan_key === key);
          const preview = fallback
            ? resolvePromoTerms(
                {
                  code: fallback.code,
                  duration_days: fallback.duration_days,
                  price_amount: fallback.list_amount,
                  promo_price_amount: fallback.promo_price_amount,
                  commission_amount: fallback.commission_amount,
                },
                form.customized
                  ? {
                      plan_key: key,
                      discount_kind: form.discountKind,
                      discount_value: Number(form.discountValue) || 0,
                      commission_kind: form.commissionKind,
                      commission_value: Number(form.commissionValue) || 0,
                    }
                  : null
              )
            : null;
          return (
            <section key={key} className="rounded-lg nz-x-bg-muted p-3">
              <h3 className="font-extrabold nz-x-ink">{PROMO_PLAN_LABELS[key]}</h3>
              {fallback && preview ? (
                <p className="text-xs nz-x-muted">
                  قائمة {fallback.list_amount} · افتراضي برومو{" "}
                  {fallback.promo_price_amount ?? "—"} وعمولة{" "}
                  {fallback.commission_amount ?? "—"} · النهائي الآن{" "}
                  <strong className="nz-x-ink">{preview.finalAmount}</strong> وعمولة{" "}
                  <strong className="nz-x-ink">{preview.commissionAmount}</strong>
                </p>
              ) : null}
              <label className="mt-2 flex items-center gap-2 text-sm font-bold nz-x-ink">
                <input
                  type="checkbox"
                  checked={form.customized}
                  onChange={(event) => setPlan(key, { customized: event.target.checked })}
                />
                تخصيص لهذا المدرس
              </label>
              {form.customized ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="nz-x-label">نوع الخصم</span>
                    <select
                      className="nz-x-input"
                      value={form.discountKind}
                      onChange={(event) =>
                        setPlan(key, { discountKind: event.target.value as PromoValueKind })
                      }
                    >
                      <option value="percent">نسبة % من القائمة</option>
                      <option value="amount">مبلغ يطرح من القائمة</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="nz-x-label">قيمة الخصم</span>
                    <input
                      className="nz-x-input"
                      type="number"
                      min={0}
                      max={form.discountKind === "percent" ? 100 : undefined}
                      step="any"
                      value={form.discountValue}
                      onChange={(event) => setPlan(key, { discountValue: event.target.value })}
                    />
                  </label>
                  <label className="block">
                    <span className="nz-x-label">نوع العمولة</span>
                    <select
                      className="nz-x-input"
                      value={form.commissionKind}
                      onChange={(event) =>
                        setPlan(key, { commissionKind: event.target.value as PromoValueKind })
                      }
                    >
                      <option value="percent">نسبة % من المدفوع</option>
                      <option value="amount">مبلغ ثابت</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="nz-x-label">قيمة العمولة</span>
                    <input
                      className="nz-x-input"
                      type="number"
                      min={0}
                      max={form.commissionKind === "percent" ? 100 : undefined}
                      step="any"
                      value={form.commissionValue}
                      onChange={(event) => setPlan(key, { commissionValue: event.target.value })}
                    />
                  </label>
                </div>
              ) : (
                <p className="mt-2 text-xs nz-x-muted">على الافتراضي العالمي.</p>
              )}
            </section>
          );
        })}
      </div>

      {error ? <p role="alert" className="nz-x-alert error mt-3 text-sm">{error}</p> : null}
      {done ? <p role="status" className="nz-x-alert success mt-3 text-sm">{done}</p> : null}
      <button type="button" disabled={busy} className="nz-x-btn sm mt-3" onClick={() => void save()}>
        {busy ? "بيحفظ…" : "حفظ إعدادات البرومو"}
      </button>
    </article>
  );
}
