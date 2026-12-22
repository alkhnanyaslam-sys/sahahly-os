"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Eye, Megaphone, Send } from "lucide-react";
import { formatDateTimeAr } from "@/lib/utils";

/**
 * إنشاء إعلان مالك (broadcast) مع معاينة حية وتأكيد قبل النشر،
 * وأزرار تغيير حالة الإعلانات الموجودة (نشر/أرشفة/مسودة — بلا حذف).
 */

export type PlanOption = { id: string; name: string };

const AUDIENCE_LABELS = { all: "كل المستخدمين", plan: "خطة محددة" } as const;
const CHANNEL_LABELS = {
  dashboard: "داخل المنصة",
  whatsapp: "واتساب",
  both: "داخل المنصة + واتساب",
} as const;

export function BroadcastForm({ plans }: { plans: PlanOption[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audienceScope, setAudienceScope] = useState<"all" | "plan">("all");
  const [planId, setPlanId] = useState("");
  const [deliveryChannel, setDeliveryChannel] = useState<"dashboard" | "whatsapp" | "both">("dashboard");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"draft" | "published" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const planName = plans.find((plan) => plan.id === planId)?.name;
  const valid =
    title.trim().length >= 2 &&
    body.trim().length >= 2 &&
    (audienceScope === "all" || Boolean(planId)) &&
    (!startsAt || !endsAt || new Date(endsAt) > new Date(startsAt));

  async function submit(status: "draft" | "published") {
    setBusy(status);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/owner/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          audienceScope,
          planId: audienceScope === "plan" ? planId : null,
          deliveryChannel,
          status,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "مقدرناش نحفظ الإعلان.");
      setSuccess(status === "published" ? "اتنشر الإعلان وبقى ساري في قناته." : "اتحفظت المسودة.");
      setTitle("");
      setBody("");
      setStartsAt("");
      setEndsAt("");
      setConfirming(false);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "حصلت مشكلة. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) setConfirming(true);
        }}
      >
        <label className="block">
          <span className="label">عنوان الإعلان</span>
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder="مثال: صيانة مجدولة الليلة"
            required
          />
        </label>
        <label className="block">
          <span className="label">نص الإعلان</span>
          <textarea
            className="input min-h-28"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={4000}
            placeholder="اكتب الرسالة زي ما هتوصل للمستخدمين…"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">الجمهور</span>
            <select
              className="input"
              value={audienceScope}
              onChange={(event) => setAudienceScope(event.target.value as "all" | "plan")}
            >
              <option value="all">{AUDIENCE_LABELS.all}</option>
              <option value="plan" disabled={plans.length === 0}>
                {AUDIENCE_LABELS.plan}{plans.length === 0 ? " (لا خطط متاحة)" : ""}
              </option>
            </select>
          </label>
          {audienceScope === "plan" ? (
            <label className="block">
              <span className="label">الخطة المستهدفة</span>
              <select className="input" value={planId} onChange={(event) => setPlanId(event.target.value)} required>
                <option value="">اختار خطة…</option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>{plan.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="label">قناة التسليم</span>
              <select
                className="input"
                value={deliveryChannel}
                onChange={(event) => setDeliveryChannel(event.target.value as typeof deliveryChannel)}
              >
                {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {audienceScope === "plan" ? (
          <label className="block">
            <span className="label">قناة التسليم</span>
            <select
              className="input"
              value={deliveryChannel}
              onChange={(event) => setDeliveryChannel(event.target.value as typeof deliveryChannel)}
            >
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">يبدأ في (اختياري — الافتراضي دلوقتي)</span>
            <input type="datetime-local" className="input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">ينتهي في (اختياري)</span>
            <input type="datetime-local" className="input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </label>
        </div>

        {deliveryChannel !== "dashboard" ? (
          <p className="alert alert-info">
            قناة واتساب بتتسجل على الإعلان، لكن الإرسال الفعلي على واتساب مش بيحصل تلقائيًا من هنا.
          </p>
        ) : null}
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        {success ? <p role="status" className="alert alert-success">{success}</p> : null}

        {confirming ? (
          <div className="alert alert-warning space-y-3">
            <p className="font-bold">راجع المعاينة جنبك — هتنشر الإعلان ده لـ{audienceScope === "all" ? "كل المستخدمين" : `خطة ${planName ?? ""}`} عبر {CHANNEL_LABELS[deliveryChannel]}؟</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => submit("published")}>
                <Send size={16} aria-hidden="true" />
                {busy === "published" ? "بينشر…" : "تأكيد النشر"}
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => setConfirming(false)}>
                رجوع للتعديل
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={!valid || busy !== null}>
              <Eye size={16} aria-hidden="true" />
              معاينة قبل النشر
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!valid || busy !== null}
              onClick={() => submit("draft")}
            >
              {busy === "draft" ? "بيحفظ…" : "حفظ كمسودة"}
            </button>
          </div>
        )}
      </form>

      <div aria-label="معاينة الإعلان" className="space-y-2">
        <p className="text-sm font-extrabold text-ink-muted">معاينة حية</p>
        <article className="card-quiet rounded-2xl border border-line bg-surface-muted p-5">
          <p className="flex items-center gap-2 text-xs font-extrabold text-sky-700 dark:text-sky-300">
            <Megaphone size={15} aria-hidden="true" />
            إعلان من إدارة المنصة
          </p>
          <h3 className="mt-2 text-lg font-extrabold text-ink">{title.trim() || "عنوان الإعلان هيظهر هنا"}</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
            {body.trim() || "نص الإعلان هيظهر هنا زي ما هيشوفه المستخدم."}
          </p>
          <dl className="mt-4 space-y-1 border-t border-line pt-3 text-xs text-ink-muted">
            <div className="flex gap-2">
              <dt className="font-bold">الجمهور:</dt>
              <dd>{audienceScope === "all" ? AUDIENCE_LABELS.all : `خطة ${planName ?? "—"}`}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-bold">القناة:</dt>
              <dd>{CHANNEL_LABELS[deliveryChannel]}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-bold">السريان:</dt>
              <dd>
                {startsAt ? `من ${formatDateTimeAr(new Date(startsAt))}` : "من لحظة النشر"}
                {endsAt ? ` إلى ${formatDateTimeAr(new Date(endsAt))}` : " — بدون تاريخ انتهاء"}
              </dd>
            </div>
          </dl>
        </article>
      </div>
    </div>
  );
}

export function BroadcastActions({
  id,
  status,
}: {
  id: string;
  status: "draft" | "published" | "archived";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function change(next: "draft" | "published" | "archived") {
    setBusy(next);
    setError("");
    try {
      const response = await fetch("/api/owner/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: next }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "مقدرناش نحدّث الحالة.");
      router.refresh();
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : "حصلت مشكلة.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {status !== "published" ? (
        <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => change("published")}>
          <Send size={14} aria-hidden="true" />
          {busy === "published" ? "بينشر…" : "نشر"}
        </button>
      ) : null}
      {status === "published" ? (
        <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => change("draft")}>
          إرجاع مسودة
        </button>
      ) : null}
      {status !== "archived" ? (
        <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => change("archived")}>
          <Archive size={14} aria-hidden="true" />
          {busy === "archived" ? "بيأرشف…" : "أرشفة"}
        </button>
      ) : null}
      {error ? <span role="alert" className="text-xs font-bold text-danger-700">{error}</span> : null}
    </span>
  );
}
