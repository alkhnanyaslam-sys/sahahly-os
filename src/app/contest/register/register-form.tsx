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
    <div className="space-y-5">
      {verified ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          رقم واتسابك متأكد.
        </p>
      ) : alreadyRegistered ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          بياناتك محفوظة. تأكيد رقم الواتساب لسه ناقص، وتقدر تكمله من صفحة الرفع.
        </p>
      ) : null}

      {whatsappLink ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-4">
          <p className="text-sm font-bold text-sky-900">ابعت الرسالة من واتساب وهنفعّلك الحساب.</p>
          <p className="mt-1 text-sm leading-7 text-sky-900/80">
            الكود بتاعك:{" "}
            <span className="font-mono text-base font-extrabold tracking-wider">{whatsappLink.code}</span>{" "}
            — اضغط الزرار، وواتساب هيفتح بالكود جاهز. ابعت الرسالة زي ما هي.
          </p>
          <a
            href={whatsappLink.wa_link}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white"
          >
            افتح واتساب وابعت الكود
          </a>
          <p className="mt-2 text-xs text-sky-900/60">
            الكود صالح {Math.round(whatsappLink.expires_in_seconds / 60)} دقايق. لو خلص، اضغط «احفظ» تاني
            وهنجيب واحد جديد.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">الاسم الثلاثي</span>
          <input
            value={form.full_name}
            onChange={(event) => update("full_name", event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
            placeholder="مثال: محمد أحمد علي"
            autoComplete="name"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-bold">الاسم على المتصدرين</span>
          <input
            value={form.display_name}
            onChange={(event) => update("display_name", event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
            placeholder="اختياري، مثال: محمد أ."
            maxLength={40}
          />
          <span className="mt-1 block text-xs text-slate-500">ده اللي بيظهر للناس. رقمك وبريدك ما بيظهروش أبدًا.</span>
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-bold">رقم الواتساب</span>
          <input
            value={form.whatsapp}
            onChange={(event) => update("whatsapp", event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
            placeholder="01xxxxxxxxx"
            inputMode="tel"
            autoComplete="tel"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-bold">المحافظة</span>
          <select
            value={form.governorate}
            onChange={(event) => update("governorate", event.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-500"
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
        <legend className="mb-2 text-sm font-bold">الشعبة</legend>
        <div className="flex flex-wrap gap-2">
          {CONTEST_TRACKS.map((track) => (
            <button
              key={track.value}
              type="button"
              onClick={() => update("academic_track", track.value)}
              className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                form.academic_track === track.value
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-300 text-slate-700 hover:border-slate-400"
              }`}
              aria-pressed={form.academic_track === track.value}
            >
              {track.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">النظام التعليمي</legend>
        <div className="flex flex-wrap gap-2">
          {CONTEST_SYSTEMS.map((system) => (
            <button
              key={system.value}
              type="button"
              onClick={() => update("educational_system", system.value)}
              className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                form.educational_system === system.value
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-300 text-slate-700 hover:border-slate-400"
              }`}
              aria-pressed={form.educational_system === system.value}
            >
              {system.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <legend className="px-1 text-sm font-bold">الموافقات</legend>
        <div className="space-y-3">
          {CONTEST_CONSENTS.map((consent) => (
            <label key={consent.type} className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={Boolean(consents[consent.type])}
                onChange={(event) =>
                  setConsents((prev) => ({ ...prev, [consent.type]: event.target.checked }))
                }
                className="mt-1 h-4 w-4 accent-sky-600"
              />
              <span>
                <span className="block text-sm font-bold">
                  {consent.label}
                  {consent.required ? <span className="text-rose-600"> *</span> : null}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-600">{consent.detail}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          اتحفظت بياناتك.
        </p>
      ) : null}

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit || busy}
        className="w-full rounded-xl bg-sky-600 px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        {busy ? "بنحفظ…" : "احفظ وكمّل"}
      </button>
      {!consents.participation ? (
        <p className="text-center text-xs text-slate-500">الموافقة على المشاركة مطلوبة عشان تكمّل.</p>
      ) : null}
    </div>
  );
}
