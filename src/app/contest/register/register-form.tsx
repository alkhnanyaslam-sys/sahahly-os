"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CONTEST_CONSENTS, CONTEST_SYSTEMS, CONTEST_TRACKS, EGYPT_GOVERNORATES } from "@/lib/contest/config";

interface Initial {
  full_name: string;
  display_name: string;
  whatsapp: string;
  academic_track: string;
  educational_system: string;
  governorate: string;
}

export default function RegisterForm({
  initial,
  alreadyRegistered,
  verified,
}: {
  initial: Initial;
  alreadyRegistered: boolean;
  verified: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<Initial>(initial);
  const [consents, setConsents] = useState<Record<string, boolean>>({
    participation: alreadyRegistered,
    library_use: false,
    ai_derivation: false,
    marketing: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // كود بيبعته الطالب هو من واتسابه: مفيش رسالة صادرة مننا، ومفيش فلوس.
  const [whatsappLink, setWhatsappLink] = useState<{
    code: string;
    wa_link: string;
    expires_in_seconds: number;
  } | null>(null);

  function update<K extends keyof Initial>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/contest/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          display_name: form.display_name.trim() || undefined,
          consents: CONTEST_CONSENTS.map((consent) => ({
            type: consent.type,
            granted: Boolean(consents[consent.type]),
          })),
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        next?: string;
        needs_whatsapp_verification?: boolean;
      };
      if (!response.ok) {
        setError(payload.error ?? "مقدرناش نحفظ بياناتك.");
        return;
      }
      setSaved(true);

      // تأكيد الرقم بيتم برسالة من الطالب نفسه، مش مننا. بنجيب الكود واللينك
      // وبنعرضهم هنا بدل ما نحوله لصفحة تانية.
      if (payload.needs_whatsapp_verification) {
        const linkResponse = await fetch("/api/contest/otp/link", { method: "POST" });
        const linkPayload = (await linkResponse.json()) as {
          status?: string;
          code?: string;
          wa_link?: string;
          expires_in_seconds?: number;
          error?: string;
        };
        if (linkResponse.ok && linkPayload.status === "link" && linkPayload.wa_link) {
          setWhatsappLink({
            code: linkPayload.code ?? "",
            wa_link: linkPayload.wa_link,
            expires_in_seconds: linkPayload.expires_in_seconds ?? 600,
          });
          return;
        }
        if (linkResponse.ok && linkPayload.status === "already_verified") {
          router.push(payload.next ?? "/contest/upload");
          router.refresh();
          return;
        }
        setError(linkPayload.error ?? "اتحفظت بياناتك، ومقدرناش نجهّز كود الواتساب. جرّب تاني.");
        return;
      }

      router.push(payload.next ?? "/contest/upload");
      router.refresh();
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  const canSubmit =
    form.full_name.trim().length >= 3 &&
    form.whatsapp.trim().length >= 8 &&
    Boolean(form.academic_track) &&
    Boolean(form.educational_system) &&
    Boolean(form.governorate) &&
    Boolean(consents.participation);

  return (
    <div className="space-y-6">
      {verified ? (
        <p className="alert-success">
          رقم واتسابك متأكد.
        </p>
      ) : alreadyRegistered ? (
        <p className="alert-warning">
          بياناتك محفوظة. تأكيد رقم الواتساب لسه ناقص، وتقدر تكمله من صفحة الرفع.
        </p>
      ) : null}

      {whatsappLink ? (
        <div className="alert-info flex-col gap-0">
          <p className="font-bold">ابعت الرسالة من واتساب وهنفعّلك الحساب.</p>
          <p className="mt-1 text-sm leading-7">
            الكود بتاعك:{" "}
            <span className="font-mono text-base font-extrabold tracking-wider">{whatsappLink.code}</span>{" "}
            — اضغط الزرار، وواتساب هيفتح بالكود جاهز. ابعت الرسالة زي ما هي.
          </p>
          <a
            href={whatsappLink.wa_link}
            target="_blank"
            rel="noreferrer"
            className="btn mt-3 bg-whatsapp text-white hover:bg-whatsapp-hover"
          >
            افتح واتساب وابعت الكود
          </a>
          <p className="mt-2 text-xs text-blue-800 dark:text-blue-200">
            الكود صالح {Math.round(whatsappLink.expires_in_seconds / 60)} دقايق. لو خلص، اضغط «احفظ» تاني
            وهنجيب واحد جديد.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">الاسم الثلاثي</span>
          <input
            value={form.full_name}
            onChange={(event) => update("full_name", event.target.value)}
            className="input"
            placeholder="مثال: محمد أحمد علي"
            autoComplete="name"
          />
        </label>

        <label className="block">
          <span className="label">الاسم على المتصدرين</span>
          <input
            value={form.display_name}
            onChange={(event) => update("display_name", event.target.value)}
            className="input"
            placeholder="اختياري، مثال: محمد أ."
            maxLength={40}
          />
          <span className="field-hint">ده اللي بيظهر للناس. رقمك وبريدك ما بيظهروش أبدًا.</span>
        </label>

        <label className="block">
          <span className="label">رقم الواتساب</span>
          <input
            value={form.whatsapp}
            onChange={(event) => update("whatsapp", event.target.value)}
            className="input"
            placeholder="01xxxxxxxxx"
            inputMode="tel"
            autoComplete="tel"
          />
        </label>

        <label className="block">
          <span className="label">المحافظة</span>
          <select
            value={form.governorate}
            onChange={(event) => update("governorate", event.target.value)}
            className="input"
          >
            <option value="">اختار المحافظة</option>
            {EGYPT_GOVERNORATES.map((governorate) => (
              <option key={governorate} value={governorate}>
                {governorate}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset>
        <legend className="label">الشعبة</legend>
        <div className="flex flex-wrap gap-2">
          {CONTEST_TRACKS.map((track) => (
            <button
              key={track.value}
              type="button"
              onClick={() => update("academic_track", track.value)}
              className={`inline-flex min-h-11 items-center rounded-control border px-4 py-2 text-sm font-semibold transition-colors ${
                form.academic_track === track.value
                  ? "border-brand bg-brand-soft dark:bg-blue-950 text-blue-800 dark:text-blue-200"
                  : "border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-muted hover:text-ink"
              }`}
              aria-pressed={form.academic_track === track.value}
            >
              {track.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">النظام التعليمي</legend>
        <div className="flex flex-wrap gap-2">
          {CONTEST_SYSTEMS.map((system) => (
            <button
              key={system.value}
              type="button"
              onClick={() => update("educational_system", system.value)}
              className={`inline-flex min-h-11 items-center rounded-control border px-4 py-2 text-sm font-semibold transition-colors ${
                form.educational_system === system.value
                  ? "border-brand bg-brand-soft dark:bg-blue-950 text-blue-800 dark:text-blue-200"
                  : "border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-muted hover:text-ink"
              }`}
              aria-pressed={form.educational_system === system.value}
            >
              {system.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <legend className="px-1 text-sm font-bold">الموافقات</legend>
        <div className="space-y-3">
          {CONTEST_CONSENTS.map((consent) => (
            <label key={consent.type} className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
              <input
                type="checkbox"
                checked={Boolean(consents[consent.type])}
                onChange={(event) =>
                  setConsents((prev) => ({ ...prev, [consent.type]: event.target.checked }))
                }
                className="mt-1.5 h-5 w-5 shrink-0 accent-brand"
              />
              <span>
                <span className="block text-sm font-bold">
                  {consent.label}
                  {consent.required ? <span className="text-danger-600"> *</span> : null}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-soft">{consent.detail}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="alert-success">
          اتحفظت بياناتك.
        </p>
      ) : null}

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit || busy}
        className="btn-primary w-full py-3"
      >
        {busy ? "بنحفظ…" : "احفظ وكمّل"}
      </button>
      {!consents.participation ? (
        <p className="text-center text-xs text-ink-muted">الموافقة على المشاركة مطلوبة عشان تكمّل.</p>
      ) : null}
    </div>
  );
}
