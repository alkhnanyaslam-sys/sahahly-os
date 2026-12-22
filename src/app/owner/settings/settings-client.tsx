"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, Loader2, Save } from "lucide-react";
import {
  currencyLabel,
  formatMoney,
  type PlatformSettings,
} from "@/lib/platform-settings-core";

/**
 * نموذج إعدادات المنصة الموصولة فعليًا، بمعاينة قبل الحفظ وتأكيد صريح.
 * كل حقل هنا له أثر حقيقي في الكود (مكتوب جنبه)، ومفيش حقول شكلية.
 */

interface Draft {
  platformName: string;
  currency: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  registrationEnabled: boolean;
  trialDays: string;
  idleMinutes: string;
}

function toDraft(settings: PlatformSettings, idleMinutes: number): Draft {
  return {
    platformName: settings.platformName,
    currency: settings.currency,
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
    registrationEnabled: settings.registrationEnabled,
    trialDays: String(settings.trialDays),
    idleMinutes: String(idleMinutes),
  };
}

export function PlatformSettingsForm({
  initial,
  initialIdleMinutes,
  canWrite,
}: {
  initial: PlatformSettings;
  initialIdleMinutes: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() =>
    toDraft(initial, initialIdleMinutes)
  );
  const [confirming, setConfirming] = useState(false);
  const [maintenanceAck, setMaintenanceAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const changes = useMemo(() => {
    const list: string[] = [];
    if (draft.platformName.trim() !== initial.platformName)
      list.push(`اسم المنصة: «${initial.platformName}» ← «${draft.platformName.trim()}»`);
    if (draft.currency.trim().toUpperCase() !== initial.currency)
      list.push(`العملة: ${initial.currency} ← ${draft.currency.trim().toUpperCase()}`);
    if (draft.maintenanceMode !== initial.maintenanceMode)
      list.push(
        draft.maintenanceMode
          ? "تفعيل وضع الصيانة: الزوار والطلاب والمدرسون هيشوفوا صفحة الصيانة فورًا"
          : "إيقاف وضع الصيانة: المنصة هترجع تشتغل للكل فورًا"
      );
    if (draft.maintenanceMessage.trim() !== initial.maintenanceMessage)
      list.push("رسالة الصيانة هتتغير");
    if (draft.registrationEnabled !== initial.registrationEnabled)
      list.push(
        draft.registrationEnabled
          ? "فتح تسجيل المدرسين والطلاب الجدد"
          : "قفل تسجيل المدرسين والطلاب الجدد (الحسابات الحالية شغالة عادي)"
      );
    if (Number(draft.trialDays) !== initial.trialDays)
      list.push(`أيام التجربة: ${initial.trialDays} ← ${draft.trialDays}`);
    if (Number(draft.idleMinutes) !== initialIdleMinutes)
      list.push(`مدة جلسة الإدارة: ${initialIdleMinutes} ← ${draft.idleMinutes} دقيقة`);
    return list;
  }, [draft, initial, initialIdleMinutes]);

  function validate(): string | null {
    if (draft.platformName.trim().length < 2 || draft.platformName.trim().length > 60)
      return "اسم المنصة لازم يكون بين حرفين و60 حرف.";
    if (!/^[A-Z]{3}$/.test(draft.currency.trim().toUpperCase()))
      return "كود العملة لازم يكون 3 حروف إنجليزية زي EGP.";
    if (draft.maintenanceMessage.trim().length < 4 || draft.maintenanceMessage.trim().length > 300)
      return "رسالة الصيانة لازم تكون بين 4 و300 حرف.";
    const trial = Number(draft.trialDays);
    if (!Number.isInteger(trial) || trial < 0 || trial > 90)
      return "أيام التجربة لازم تكون عدد صحيح بين 0 و90.";
    const idle = Number(draft.idleMinutes);
    if (!Number.isInteger(idle) || idle < 5 || idle > 720)
      return "مدة الجلسة لازم تكون عدد صحيح بين 5 و720 دقيقة.";
    return null;
  }

  async function save() {
    const problem = validate();
    if (problem) {
      setError(problem);
      setConfirming(false);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform_name: draft.platformName.trim(),
          currency: draft.currency.trim().toUpperCase(),
          maintenance_mode: draft.maintenanceMode,
          maintenance_message: draft.maintenanceMessage.trim(),
          registration_enabled: draft.registrationEnabled,
          default_trial_days: Number(draft.trialDays),
          owner_idle_timeout_minutes: Number(draft.idleMinutes),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) throw new Error(body?.error ?? "الحفظ فشل.");
      setMessage("اتحفظت الإعدادات وبقت سارية. الصيانة والتسجيل بيأثروا فورًا، واللاندنج بيتحدث خلال دقيقة.");
      setConfirming(false);
      setMaintenanceAck(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  const previewCurrency = /^[A-Z]{3}$/.test(draft.currency.trim().toUpperCase())
    ? draft.currency.trim().toUpperCase()
    : initial.currency;

  return (
    <div className="space-y-5">
      {!canWrite ? (
        <div className="alert alert-warning" role="note">
          دورك الإداري يقدر يشوف الإعدادات بس. تغييرها للمالك فقط.
        </div>
      ) : null}

      <fieldset disabled={!canWrite || busy} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">اسم المنصة</span>
            <input
              className="input"
              value={draft.platformName}
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, platformName: e.target.value })}
            />
            <span className="mt-1 block text-xs text-ink-muted">
              بيظهر في عنوان المتصفح والتذييل وصفحة الصيانة.
            </span>
          </label>
          <label className="block">
            <span className="label">العملة (كود ISO)</span>
            <input
              className="input tabular-nums"
              value={draft.currency}
              maxLength={3}
              dir="ltr"
              onChange={(e) => setDraft({ ...draft, currency: e.target.value.toUpperCase() })}
            />
            <span className="mt-1 block text-xs text-ink-muted">
              وحدة الأسعار المعروضة. الأرقام نفسها مش بتتحوّل بسعر صرف.
            </span>
          </label>
          <label className="block">
            <span className="label">أيام التجربة المجانية</span>
            <input
              className="input tabular-nums"
              type="number"
              min={0}
              max={90}
              value={draft.trialDays}
              onChange={(e) => setDraft({ ...draft, trialDays: e.target.value })}
            />
            <span className="mt-1 block text-xs text-ink-muted">
              للمدرس من يوم تسجيله، وللطالب محسوبة من تاريخ إنشاء حسابه.
            </span>
          </label>
          <label className="block">
            <span className="label">مدة جلسة بوابة الإدارة (بالدقائق)</span>
            <input
              className="input tabular-nums"
              type="number"
              min={5}
              max={720}
              step={5}
              value={draft.idleMinutes}
              onChange={(e) => setDraft({ ...draft, idleMinutes: e.target.value })}
            />
            <span className="mt-1 block text-xs text-ink-muted">
              بتطبق على جلسات الدخول الجاية. الحد الأقصى 12 ساعة.
            </span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="card flex items-start gap-3 p-4">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={draft.registrationEnabled}
              onChange={(e) => setDraft({ ...draft, registrationEnabled: e.target.checked })}
            />
            <span>
              <span className="block font-extrabold text-ink">التسجيل مفتوح</span>
              <span className="block text-xs leading-6 text-ink-muted">
                قفله بيمنع إنشاء حسابات مدرسين وطلاب جدد من السيرفر.
                الحسابات الحالية والدخول شغالين عادي.
              </span>
            </span>
          </label>
          <label className="card flex items-start gap-3 p-4">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={draft.maintenanceMode}
              onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })}
            />
            <span>
              <span className="block font-extrabold text-ink">وضع الصيانة</span>
              <span className="block text-xs leading-6 text-ink-muted">
                الزوار والطلاب والمدرسون هيشوفوا صفحة الصيانة.
                بوابة الإدارة بتفضل مفتوحة عشان تقدر تقفله.
              </span>
            </span>
          </label>
        </div>

        <label className="block">
          <span className="label">رسالة الصيانة</span>
          <textarea
            className="input min-h-20"
            value={draft.maintenanceMessage}
            maxLength={300}
            onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
          />
        </label>
      </fieldset>

      <section className="card space-y-3 p-5" aria-label="معاينة قبل الحفظ">
        <h3 className="flex items-center gap-2 font-extrabold text-ink">
          <Eye size={18} aria-hidden="true" /> معاينة قبل الحفظ
        </h3>
        <ul className="space-y-1 text-sm leading-7 text-ink-soft">
          <li>
            عنوان المتصفح: <bdi>{draft.platformName.trim() || initial.platformName} | نظام المدرس والسنتر والطالب</bdi>
          </li>
          <li>
            مثال سعر: باقة البداية {formatMoney(350, previewCurrency)} / شهريًا
            {previewCurrency !== "EGP" ? ` (الوحدة ${currencyLabel(previewCurrency)} بدل جنيه)` : ""}
          </li>
          <li>
            التسجيل: {draft.registrationEnabled ? "مفتوح للمدرسين والطلاب الجدد" : "مقفول — صفحة التسجيل هتعلن القفل والسيرفر هيرفض أي حساب جديد"}
          </li>
          <li>
            التجربة: {draft.trialDays || "0"} يوم مجانًا للحسابات الجديدة
          </li>
          <li>
            الصيانة:{" "}
            {draft.maintenanceMode
              ? `شغالة — «${draft.maintenanceMessage.trim()}»`
              : "مقفولة — المنصة شغالة للكل"}
          </li>
        </ul>
        {changes.length > 0 ? (
          <div className="alert alert-warning" role="note">
            <strong>اللي هيتغير فعلًا:</strong>
            <ul className="mt-1 list-inside list-disc">
              {changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">مفيش تغييرات لسه عن القيم الحالية.</p>
        )}
      </section>

      {canWrite && !confirming ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || changes.length === 0}
          onClick={() => {
            const problem = validate();
            if (problem) setError(problem);
            else {
              setError(null);
              setConfirming(true);
            }
          }}
        >
          <Save size={16} aria-hidden="true" /> مراجعة وتأكيد الحفظ
        </button>
      ) : null}

      {canWrite && confirming ? (
        <section className="alert alert-warning space-y-3" role="alertdialog" aria-label="تأكيد حفظ الإعدادات">
          <p className="flex items-start gap-2 font-bold">
            <AlertTriangle size={18} aria-hidden="true" className="mt-1 shrink-0" />
            تأكيد: التغييرات اللي فوق هتتسجل وتسري فورًا وتتسجل في سجل النشاط باسمك.
          </p>
          {draft.maintenanceMode && !initial.maintenanceMode ? (
            <label className="flex items-start gap-2 text-sm font-bold">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={maintenanceAck}
                onChange={(e) => setMaintenanceAck(e.target.checked)}
              />
              فاهم إن تفعيل الصيانة هيوقف المنصة عن الزوار والطلاب والمدرسين فورًا، وبوابة الإدارة بس اللي هتفضل مفتوحة.
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                busy ||
                (draft.maintenanceMode && !initial.maintenanceMode && !maintenanceAck)
              }
              onClick={save}
            >
              {busy ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Save size={16} aria-hidden="true" />
              )}
              تأكيد الحفظ
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              رجوع للتعديل
            </button>
          </div>
        </section>
      ) : null}

      {message ? <div className="alert alert-success" role="status">{message}</div> : null}
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    </div>
  );
}
