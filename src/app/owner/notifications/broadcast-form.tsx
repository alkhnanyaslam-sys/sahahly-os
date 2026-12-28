"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";
import { formatDateTimeAr } from "@/lib/utils";

/**
 * إنشاء إعلان مالك (broadcast) مع معاينة حية وتأكيد قبل النشر،
 * وأزرار تغيير حالة الإعلانات الموجودة (نشر/أرشفة/مسودة — بلا حذف).
 */

export type PlanOption = { id: string; name: string };
export type TargetOption = { id: string; name: string; parentId?: string | null };

export type AudienceScope =
  | "all"
  | "students"
  | "teachers"
  | "plan"
  | "system"
  | "grade"
  | "track";

const AUDIENCE_LABELS: Record<AudienceScope, string> = {
  all: "الكل (طلاب ومدرسون)",
  students: "الطلاب فقط",
  teachers: "المدرسون فقط",
  plan: "خطة محددة",
  system: "نظام محدد",
  grade: "صف محدد",
  track: "شعبة محددة",
};

/** نطاقات تحتاج migration 057؛ قبلها تظهر معطّلة بسبب صادق. */
const TARGETING_SCOPES: AudienceScope[] = ["students", "teachers", "system", "grade", "track"];
const CHANNEL_LABELS = {
  dashboard: "داخل المنصة",
  whatsapp: "واتساب",
  both: "داخل المنصة + واتساب",
} as const;

export function BroadcastForm({
  plans,
  systems = [],
  grades = [],
  tracks = [],
  targetingAvailable = false,
}: {
  plans: PlanOption[];
  systems?: TargetOption[];
  grades?: TargetOption[];
  tracks?: TargetOption[];
  /** أعمدة استهداف 057 موجودة في قاعدة البيانات الحالية؟ */
  targetingAvailable?: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audienceScope, setAudienceScope] = useState<AudienceScope>("all");
  const [planId, setPlanId] = useState("");
  const [systemId, setSystemId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [trackId, setTrackId] = useState("");
  const [deliveryChannel, setDeliveryChannel] = useState<"dashboard" | "whatsapp" | "both">("dashboard");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"draft" | "published" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const planName = plans.find((plan) => plan.id === planId)?.name;
  const systemName = systems.find((row) => row.id === systemId)?.name;
  const gradeName = grades.find((row) => row.id === gradeId)?.name;
  const trackName = tracks.find((row) => row.id === trackId)?.name;
  const audienceLabel =
    audienceScope === "plan"
      ? `خطة ${planName ?? "—"}`
      : audienceScope === "system"
        ? `نظام ${systemName ?? "—"}`
        : audienceScope === "grade"
          ? `صف ${gradeName ?? "—"}`
          : audienceScope === "track"
            ? `شعبة ${trackName ?? "—"}`
            : AUDIENCE_LABELS[audienceScope];
  const valid =
    title.trim().length >= 2 &&
    body.trim().length >= 2 &&
    (audienceScope !== "plan" || Boolean(planId)) &&
    (audienceScope !== "system" || Boolean(systemId)) &&
    (audienceScope !== "grade" || Boolean(gradeId)) &&
    (audienceScope !== "track" || Boolean(trackId)) &&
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
          systemId: audienceScope === "system" ? systemId : null,
          gradeId: audienceScope === "grade" ? gradeId : null,
          trackId: audienceScope === "track" ? trackId : null,
          deliveryChannel,
          status,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "مقدرناش نحفظ الإعلان.");
      setSuccess(
        status === "published"
          ? deliveryChannel === "whatsapp"
            ? "اتنشر الإعلان، بس قناته واتساب بس: مش هيظهر داخل المنصة ومفيش إرسال واتساب تلقائي."
            : "اتنشر الإعلان وهيظهر في إشعارات المستهدفين داخل المنصة."
          : "اتحفظت المسودة ومش هتظهر لحد لحد ما تنشرها."
      );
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
    <div>
      <form
        className="nz-x-form" style={{ marginTop: ".8rem" }}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) setConfirming(true);
        }}
      >
        <div className="nz-x-field full"><label>عنوان الإعلان</label>
          <input
            className="nz-x-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder="مثال: معسكر المراجعة بدأ"
            required
          />
        </div>
        <div className="nz-x-field full"><label>نص الإعلان</label>
          <textarea
            className="nz-x-input min-h-28"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={4000}
            placeholder="اكتب رسالة واضحة وقصيرة للجمهور المحدد…"
            required
          />
        </div>
        <>
          <div className="nz-x-field">
            <label>الجمهور</label>
            <select
              className="nz-x-input"
              value={audienceScope}
              onChange={(event) => setAudienceScope(event.target.value as AudienceScope)}
            >
              {(Object.keys(AUDIENCE_LABELS) as AudienceScope[]).map((scope) => {
                const needsMigration = TARGETING_SCOPES.includes(scope) && !targetingAvailable;
                const noOptions =
                  (scope === "plan" && plans.length === 0) ||
                  (scope === "system" && systems.length === 0) ||
                  (scope === "grade" && grades.length === 0) ||
                  (scope === "track" && tracks.length === 0);
                return (
                  <option key={scope} value={scope} disabled={needsMigration || noOptions}>
                    {AUDIENCE_LABELS[scope]}
                    {needsMigration ? " (يحتاج migration 057)" : noOptions ? " (لا خيارات متاحة)" : ""}
                  </option>
                );
              })}
            </select>
          </div>
          {audienceScope === "plan" ? (
            <div className="nz-x-field">
              <label>الخطة المستهدفة</label>
              <select className="nz-x-input" value={planId} onChange={(event) => setPlanId(event.target.value)} required>
                <option value="">اختار خطة…</option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>{plan.name}</option>
                ))}
              </select>
            </div>
          ) : audienceScope === "system" ? (
            <div className="nz-x-field">
              <label>النظام المستهدف</label>
              <select className="nz-x-input" value={systemId} onChange={(event) => setSystemId(event.target.value)} required>
                <option value="">اختار نظامًا…</option>
                {systems.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </div>
          ) : audienceScope === "grade" ? (
            <div className="nz-x-field">
              <label>الصف المستهدف</label>
              <select className="nz-x-input" value={gradeId} onChange={(event) => setGradeId(event.target.value)} required>
                <option value="">اختار صفًا…</option>
                {grades.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </div>
          ) : audienceScope === "track" ? (
            <div className="nz-x-field">
              <label>الشعبة المستهدفة</label>
              <select className="nz-x-input" value={trackId} onChange={(event) => setTrackId(event.target.value)} required>
                <option value="">اختار شعبة…</option>
                {tracks.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="nz-x-field">
              <label>قناة التسليم</label>
              <select
                className="nz-x-input"
                value={deliveryChannel}
                onChange={(event) => setDeliveryChannel(event.target.value as typeof deliveryChannel)}
              >
                {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          )}
        </>
        {!targetingAvailable ? (
          <p className="nz-x-alert warning full">
            استهداف الطلاب فقط/المدرسين فقط/نظام/صف/شعبة محتاج migration 057 مطبّقة في قاعدة
            البيانات؛ لحد ما تتطبق المتاح هنا هو الكل أو خطة محددة، ومفيش إعلان هيتحفظ باستهداف
            مش مدعوم.
          </p>
        ) : null}
        {audienceScope === "plan" || audienceScope === "system" || audienceScope === "grade" || audienceScope === "track" ? (
          <div className="nz-x-field">
            <label>قناة التسليم</label>
            <select
              className="nz-x-input"
              value={deliveryChannel}
              onChange={(event) => setDeliveryChannel(event.target.value as typeof deliveryChannel)}
            >
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        ) : null}
        <>
          <div className="nz-x-field">
            <label>يبدأ في (اختياري — الافتراضي دلوقتي)</label>
            <input type="datetime-local" className="nz-x-input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div className="nz-x-field">
            <label>ينتهي في (اختياري)</label>
            <input type="datetime-local" className="nz-x-input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </div>
        </>

        {deliveryChannel !== "dashboard" ? (
          <p className="nz-x-alert info full">
            قناة واتساب بتتسجل على الإعلان، لكن الإرسال الفعلي على واتساب مش بيحصل تلقائيًا من هنا.
          </p>
        ) : null}
        {error ? <p role="alert" className="nz-x-alert error full">{error}</p> : null}
        {success ? <p role="status" className="nz-x-alert success full">{success}</p> : null}

        {confirming ? (
          <div className="nz-x-alert warning full space-y-3">
            <p className="font-bold">راجع المعاينة جنبك — هتنشر الإعلان ده لـ{audienceLabel} عبر {CHANNEL_LABELS[deliveryChannel]}؟</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="nz-x-btn teal" disabled={busy !== null} onClick={() => submit("published")}>
                <DemoIcon name="send" size={16} />
                {busy === "published" ? "بينشر…" : "نشر / تفعيل الإعلان"}
              </button>
              <button type="button" className="nz-x-ghost" disabled={busy !== null} onClick={() => setConfirming(false)}>
                رجوع للتعديل
              </button>
            </div>
          </div>
        ) : (
          <div className="full" style={{ display: "flex", gap: ".55rem", flexWrap: "wrap" }}>
            <button type="submit" className="nz-x-btn" disabled={!valid || busy !== null}>
              <DemoIcon name="eye" size={16} />
              معاينة
            </button>
            <button
              type="button"
              className="nz-x-ghost"
              disabled={!valid || busy !== null}
              onClick={() => submit("draft")}
            >
              {busy === "draft" ? "بيحفظ…" : "حفظ كمسودة"}
            </button>
          </div>
        )}
      </form>

      <div aria-label="معاينة الإعلان" style={{ marginTop: "1rem" }}>
        <h3 className="nz-x-h3" style={{ fontSize: "1.02rem", fontWeight: 700 }}>معاينة حية — كما يراها الجمهور المحدد</h3>
        <p className="card-sub">لو اخترت «المدرسون فقط» فالمعاينة دي هي شكل الإعلان عند المدرس، ومش هيظهر للطالب. ولو اخترت صفًا معينًا هيظهر لطلاب الصف ده بس.</p>
        <div className="nz-x-banner blue" role="status" style={{ marginTop: ".8rem" }}>
          <span className="nz-x-pill">{audienceLabel}</span>
          <span className="nz-x-pill">{CHANNEL_LABELS[deliveryChannel]}</span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <b>{title.trim() || "عنوان الإعلان هيظهر هنا"}</b>
            <p>{body.trim() || "نص الإعلان هيظهر هنا زي ما هيشوفه المستخدم."}</p>
            <p>
              {startsAt ? `من ${formatDateTimeAr(new Date(startsAt))}` : "من لحظة النشر"}
              {endsAt ? ` إلى ${formatDateTimeAr(new Date(endsAt))}` : " — بدون تاريخ انتهاء"}
            </p>
          </div>
        </div>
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
        <button type="button" className="nz-x-ghost" disabled={busy !== null} onClick={() => change("published")}>
          <DemoIcon name="send" size={14} />
          {busy === "published" ? "بيفعّل…" : "تفعيل (نشر)"}
        </button>
      ) : null}
      {status === "published" ? (
        <button type="button" className="nz-x-ghost" disabled={busy !== null} onClick={() => change("draft")}>
          إيقاف (مسودة)
        </button>
      ) : null}
      {status !== "archived" ? (
        <button type="button" className="nz-x-ghost" disabled={busy !== null} onClick={() => change("archived")}>
          <DemoIcon name="doc" size={14} />
          {busy === "archived" ? "بيأرشف…" : "أرشفة"}
        </button>
      ) : null}
      {error ? <span role="alert" className="text-xs font-bold nz-x-rose">{error}</span> : null}
    </span>
  );
}
