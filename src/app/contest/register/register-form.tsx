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
  active,
  rejected,
  decisionNote,
  emailMasked,
  channels,
  verificationOpenInitially,
}: {
  initial: Initial;
  alreadyRegistered: boolean;
  verified: boolean;
  active: boolean;
  rejected: boolean;
  decisionNote: string | null;
  emailMasked: string | null;
  channels: { email: boolean; whatsapp: boolean };
  /** مشارك راجع والصفحة مفتوحة على تأكيده: الكارت يبقى مفتوح من الأول. */
  verificationOpenInitially?: boolean;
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
  // التحقق بالبريد: القناة الشغالة دلوقتي، من غير ما نستنى مزوّد واتساب.
  const [verificationOpen, setVerificationOpen] = useState(Boolean(verificationOpenInitially));
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
        needs_verification?: boolean;
        needs_whatsapp_verification?: boolean;
        channels?: { email: boolean; whatsapp: boolean };
      };
      if (!response.ok) {
        setError(payload.error ?? "مقدرناش نحفظ بياناتك.");
        return;
      }
      setSaved(true);

      // التحقق مش تفعيل: بعد الحفظ بنسيب الطالب يأكد بريده (أو رقمه)، وحسابه
      // بيروح لطابور المراجعة. الرفع بيفتح بعد موافقة فريق المسابقة.
      if (!payload.needs_verification) {
        router.push(payload.next ?? "/contest/upload");
        router.refresh();
        return;
      }

      setVerificationOpen(true);
      if (channels.email) {
        await sendEmailCode();
      } else if (channels.whatsapp) {
        await startWhatsappLink();
      }
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  /** كود على البريد المسجّل في الحساب. مفيش عنوان جاي من المتصفح. */
  async function sendEmailCode() {
    setCodeBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/contest/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "email" }),
      });
      const payload = (await response.json()) as {
        status?: string;
        target?: string | null;
        message?: string;
        error?: string;
      };
      if (response.ok && (payload.status === "sent" || payload.status === "already_verified")) {
        setEmailSentTo(payload.target ?? "");
        setNotice(payload.message ?? "بعتنالك كود على بريدك.");
        return;
      }
      setError(payload.error ?? "مقدرناش نبعت الكود. جرّب تاني.");
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setCodeBusy(false);
    }
  }

  /** تأكيد الكود: بيثبت الملكية بس، والتفعيل قرار فريق المسابقة. */
  async function verifyCode() {
    setCodeBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/contest/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const payload = (await response.json()) as { status?: string; message?: string; error?: string };
      if (response.ok) {
        setNotice(payload.message ?? "اتأكد. حسابك راح للمراجعة.");
        setVerificationOpen(false);
        setWhatsappLink(null);
        router.refresh();
        return;
      }
      setError(payload.error ?? "الكود مش مظبوط.");
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setCodeBusy(false);
    }
  }

  /** قناة «الطالب يبعت الأول»: مفيش رسالة صادرة مننا، ومفيش فلوس. */
  async function startWhatsappLink() {
    setCodeBusy(true);
    setError(null);
    try {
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
        setNotice("رقم واتسابك متأكد بالفعل.");
        return;
      }
      setError(linkPayload.error ?? "مقدرناش نجهّز كود الواتساب. جرّب البريد.");
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setCodeBusy(false);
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
      {rejected ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          مشاركتك متوقفة.{decisionNote ? ` السبب: ${decisionNote}` : ""} كلّم فريق المسابقة لو محتاج توضيح.
        </p>
      ) : active ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          حسابك متفعّل في المسابقة. تقدر ترفع ملفاتك.
        </p>
      ) : verified ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          بياناتك متأكدة، وحسابك مستني موافقة فريق المسابقة. الرفع بيفتح بعد الموافقة.
        </p>
      ) : alreadyRegistered ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          بياناتك محفوظة. فاضل تأكيد بريدك أو رقمك، وبعدها حسابك بيروح للمراجعة.
        </p>
      ) : null}

      {verificationOpen ? (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-4">
          <p className="text-sm font-bold text-sky-900">فاضل خطوة واحدة: أكّد إن الوسيلة بتاعتك.</p>
          <p className="text-xs leading-6 text-sky-900/70">
            التحقق بيثبت إن البريد أو الرقم بتاعك فعلًا. بعد كده حسابك بيروح لفريق المسابقة للموافقة.
          </p>

          {channels.email ? (
            <div className="rounded-lg bg-white/70 p-3">
              <p className="text-sm font-bold text-sky-900">
                كود على بريدك {emailMasked ? <span className="font-mono text-xs">{emailMasked}</span> : null}
              </p>
              {emailSentTo === null ? (
                <button
                  type="button"
                  onClick={sendEmailCode}
                  disabled={codeBusy}
                  className="mt-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white disabled:bg-slate-300"
                >
                  {codeBusy ? "بنبعت…" : "ابعت الكود على بريدي"}
                </button>
              ) : (
                <div className="mt-2 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={code}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      aria-label="كود التحقق"
                      className="w-40 rounded-xl border border-slate-300 px-3 py-2.5 text-center font-mono text-lg tracking-[0.4em] outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={verifyCode}
                      disabled={code.length !== 6 || codeBusy}
                      className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white disabled:bg-slate-300"
                    >
                      {codeBusy ? "بنأكد…" : "أكّد الكود"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={sendEmailCode}
                    disabled={codeBusy}
                    className="text-xs font-bold text-sky-700 underline"
                  >
                    مفيش كود؟ ابعت واحد تاني
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {channels.whatsapp ? (
            <div className="rounded-lg bg-white/70 p-3">
              {whatsappLink ? (
                <>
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
                </>
              ) : (
                <button
                  type="button"
                  onClick={startWhatsappLink}
                  disabled={codeBusy}
                  className="rounded-xl border border-emerald-600 px-4 py-2.5 text-sm font-bold text-emerald-700 disabled:border-slate-300 disabled:text-slate-400"
                >
                  أو أكّد برقم واتساب
                </button>
              )}
            </div>
          ) : null}

          {!channels.email && !channels.whatsapp ? (
            <p className="text-xs leading-6 text-rose-800">
              مفيش قناة تحقق متاحة على السيرفر دلوقتي. كلّم فريق المسابقة.
            </p>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</p>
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
