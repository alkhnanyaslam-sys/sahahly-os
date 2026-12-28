"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useCallback, useEffect, useState } from "react";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { formatDateAr } from "@/lib/utils";
import { SUPPORT_PHONE_DISPLAY } from "@/lib/wa-link";

interface SettingsState {
  available: boolean;
  whatsappNumber: string | null;
  linkedAt: string | null;
  welcomeMessage: string;
  messageTemplates: Record<string, string>;
}

const TEMPLATE_FIELDS: { key: string; label: string; hint: string; placeholder: string }[] = [
  {
    key: "absence",
    label: "قالب الغياب",
    hint: "المتغيرات: {student} اسم الطالب، {date} التاريخ.",
    placeholder: "{student} كان غايب النهاردة {date}. حابب أعرف السبب.",
  },
  {
    key: "result",
    label: "قالب النتيجة",
    hint: "المتغيرات: {student}، {assessment} اسم الامتحان، {score} الدرجة، {total} الدرجة الكلية.",
    placeholder: "نتيجة {student} في {assessment}: {score} من {total}.",
  },
  {
    key: "report",
    label: "قالب التقرير الشهري",
    hint: "المتغيرات: {student}، {month} الشهر، {present} أيام الحضور، {absent} أيام الغياب.",
    placeholder: "تقرير {student} لشهر {month}: حضر {present} وغاب {absent}.",
  },
  {
    key: "payment",
    label: "قالب الاشتراك",
    hint: "المتغيرات: {student}، {month} الشهر، {amount} المبلغ.",
    placeholder: "اشتراك {student} لشهر {month}: {amount}.",
  },
  {
    key: "weakness",
    label: "قالب تنبيه الضعف",
    hint: "المتغيرات: {student}، {topic} الدرس أو النقطة الضعيفة.",
    placeholder: "{student} محتاج يركز على {topic} الفترة الجاية.",
  },
];

/**
 * «واتساب المدرس — رقمي الخاص» (الطريقة 1 المعتمدة 2026-12-24):
 * المدرس يكتب رقمه بنفسه ويربطه بحسابه فقط. مفيش إرسال تلقائي ولا جلسة QR؛
 * الإرسال روابط wa.me تفتح واتسابه هو على محادثة ولي الأمر وهو يضغط إرسال.
 * QR هنا حقيقي ويرمز https://wa.me/<رقمه الدولي> عشان الطلاب/الأهالي يوصلوا له.
 * رقم دعم/تفعيل المنصة منفصل تمامًا ولا يُستخدم لنتائج المدرس.
 */
export default function TeacherWhatsAppSettings({ teacherName }: { teacherName: string }) {
  const [state, setState] = useState<SettingsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [numberInput, setNumberInput] = useState("");
  const [welcome, setWelcome] = useState("");
  const [templates, setTemplates] = useState<Record<string, string>>({});
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const applyState = useCallback((data: SettingsState) => {
    setState(data);
    setNumberInput(data.whatsappNumber ?? "");
    setWelcome(data.welcomeMessage ?? "");
    setTemplates(data.messageTemplates ?? {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/teacher/whatsapp", { cache: "no-store" });
        const data = (await response.json().catch(() => ({}))) as Partial<SettingsState> & {
          error?: string;
        };
        if (cancelled) return;
        if (!response.ok || data.available === undefined) {
          setLoadError(data.error || "مقدرناش نقرأ إعدادات الواتساب. حدّث الصفحة وجرّب تاني.");
          return;
        }
        applyState({
          available: data.available,
          whatsappNumber: data.whatsappNumber ?? null,
          linkedAt: data.linkedAt ?? null,
          welcomeMessage: data.welcomeMessage ?? "",
          messageTemplates: data.messageTemplates ?? {},
        });
      } catch {
        if (!cancelled) setLoadError("مفيش اتصال. حدّث الصفحة وجرّب تاني.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyState]);

  const waLink = state?.whatsappNumber ? `https://wa.me/${state.whatsappNumber}` : null;

  useEffect(() => {
    if (!waLink) {
      setQr(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const url = await QRCode.toDataURL(waLink, { width: 320, margin: 2 });
        if (!cancelled) setQr(url);
      } catch {
        if (!cancelled) setQr(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [waLink]);

  async function save(action: string, payload: Record<string, unknown>, okText: string) {
    setBusy(action);
    setFeedback(null);
    try {
      const response = await fetch("/api/teacher/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<SettingsState> & {
        error?: string;
        message?: string;
      };
      if (data.available === false) {
        setState((prev) => (prev ? { ...prev, available: false } : prev));
        setFeedback({ kind: "error", text: data.message || "يتفعل بعد تحديث قاعدة البيانات." });
        return;
      }
      if (!response.ok) {
        setFeedback({ kind: "error", text: data.error || "مقدرناش نحفظ. جرّب تاني." });
        return;
      }
      applyState({
        available: true,
        whatsappNumber: data.whatsappNumber ?? null,
        linkedAt: data.linkedAt ?? null,
        welcomeMessage: data.welcomeMessage ?? "",
        messageTemplates: data.messageTemplates ?? {},
      });
      setFeedback({ kind: "ok", text: okText });
    } catch {
      setFeedback({ kind: "error", text: "مفيش اتصال. جرّب تاني." });
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!waLink) return;
    try {
      await navigator.clipboard.writeText(waLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ kind: "error", text: "النسخ ما اشتغلش. انسخ الرابط يدويًا." });
    }
  }

  async function shareLink() {
    if (!waLink) return;
    const shareData = { title: `واتساب ${teacherName}`, text: `كلّمني على واتساب: ${waLink}`, url: waLink };
    try {
      if (navigator.share) await navigator.share(shareData);
      else await copyLink();
    } catch {
      // المستخدم قفل نافذة المشاركة؛ مش خطأ.
    }
  }

  return (
    <SectionCard
      title="واتساب المدرس — رقمي الخاص"
      subtitle="الطريقة 1: رقمك المنفصل مربوط بحسابك إنت بس، والإرسال من واتسابك بإيدك"
      icon="message"
      tone="teal"
      ariaLabel="واتساب المدرس — رقمي الخاص"
      bodyClassName="p-4 sm:p-5"
    >
      <ol className="grid gap-2.5 sm:grid-cols-3">
        {[
          "اكتب رقم واتسابك واربطه بحسابك",
          "المنصة تجهّز الرسالة وتفتحها في واتسابك",
          "إنت تضغط إرسال — واحدًا تلو الآخر",
        ].map((step, index) => (
          <li key={step} className="flex items-center gap-2.5 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3 text-[0.8125rem] font-bold leading-6 text-[light-dark(#334155,#c3d2ea)]">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#0a8a74] text-xs font-extrabold text-white" aria-hidden="true">
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
        ده رقمك إنت، ومحدش تاني من المدرسين يقدر يشوفه أو يستخدمه. المنصة ما بتبعتش من
        رقمك أبدًا ولا تلقائيًا: النتائج والتقارير والغياب والاشتراك بتتفتح رسالة جاهزة في
        واتسابك على محادثة ولي الأمر. رقم دعم وتفعيل المنصة {SUPPORT_PHONE_DISPLAY} منفصل تمامًا ومش بيُستخدم لنتائجك أبدًا.
      </p>

      {loadError ? (
        <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] mt-4 px-3 py-2 text-sm" role="alert">
          {loadError}
        </p>
      ) : state === null ? (
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]" role="status">
          <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
          بنقرأ إعدادات الواتساب...
        </p>
      ) : !state.available ? (
        <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] mt-4 px-3 py-2 text-sm" role="status">
          ربط الرقم مستني هجرة قاعدة البيانات 056. أول ما تتطبق هتقدر تربط رقمك هنا
          وتشارك رابطه وQR بتاعه، وباقي الصفحة شغالة عادي. دي حالة حقيقية مش خطأ عندك.
        </p>
      ) : (
        <div className="mt-4 space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusPill tone={state.whatsappNumber ? "success" : "quiet"}>
              {state.whatsappNumber ? "رقمك مربوط بحسابك" : "لسه مش مربوط"}
            </StatusPill>
            {state.whatsappNumber && state.linkedAt ? (
              <span className="text-[light-dark(#5d6d8c,#a9b8d2)]">اتربط يوم {formatDateAr(state.linkedAt)}</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-56 flex-1 space-y-1.5">
              <span className="text-sm font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">رقم الواتساب الخاص بيك</span>
              <input
                value={numberInput}
                onChange={(event) => setNumberInput(event.target.value)}
                placeholder="01012345678"
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
              />
            </label>
            <button
              type="button"
              className="nz-btn nz-sm min-h-11 px-4"
              disabled={busy !== null || !numberInput.trim()}
              onClick={() =>
                save("link", { whatsapp_number: numberInput.trim() }, "رقمك اتربط بحسابك.")
              }
            >
              <DemoIcon name="link" size={16} aria-hidden="true" />
              {busy === "link" ? "بيتربط..." : state.whatsappNumber ? "غيّر الرقم" : "اربط الرقم"}
            </button>
            {state.whatsappNumber ? (
              <button
                type="button"
                className="nz-ghost-btn min-h-11 px-4"
                disabled={busy !== null}
                onClick={() => save("unlink", { whatsapp_number: null }, "فكينا ربط الرقم.")}
              >
                <DemoIcon name="unlink" size={16} aria-hidden="true" />
                {busy === "unlink" ? "بيتفك..." : "فك الربط"}
              </button>
            ) : null}
          </div>

          {waLink ? (
            <div className="flex flex-wrap items-start gap-5">
              {qr ? (
                <figure className="space-y-2 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-3 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qr}
                    alt={`QR واتساب ${teacherName}`}
                    width={180}
                    height={180}
                    loading="lazy"
                    decoding="async"
                    className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] nz-qr-white p-2"
                  />
                  <figcaption className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                    أي حد يمسحه يفتح محادثة واتساب معاك
                  </figcaption>
                  <a href={qr} download="nazemly-teacher-whatsapp.png" className="nz-ghost-btn min-h-11 px-4">
                    <DemoIcon name="download" size={16} aria-hidden="true" /> نزّل QR
                  </a>
                </figure>
              ) : null}
              <div className="min-w-64 flex-1 space-y-3">
                <code dir="ltr" className="block truncate rounded-[12px] bg-[light-dark(#edf1f8,#1b2947)] px-4 py-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
                  {waLink}
                </code>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="nz-ghost-btn min-h-11 px-4" onClick={copyLink}>
                    <DemoIcon name="copy" size={16} aria-hidden="true" /> {copied ? "اتنسخ" : "انسخ الرابط"}
                  </button>
                  <button type="button" className="nz-ghost-btn min-h-11 px-4" onClick={shareLink}>
                    <DemoIcon name="share" size={16} aria-hidden="true" /> شارك الرابط
                  </button>
                </div>
                <p className="text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
                  شارك الرابط أو الـ QR مع طلابك وأولياء الأمور عشان يوصلوا لك على رقمك إنت.
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-2 border-t border-[light-dark(#e2e8f4,#263453)] pt-5">
            <label htmlFor="teacher-welcome" className="text-[0.9375rem] font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">
              رسالة الترحيب بتاعتك
            </label>
            <p className="text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
              رسالتك إنت لطلابك وأولياء الأمور. سيبها فاضية لو مش عايز رسالة ترحيب — مفيش
              رسالة إعلانية افتراضية من المنصة.
            </p>
            <textarea
              id="teacher-welcome"
              value={welcome}
              onChange={(event) => setWelcome(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={`أهلًا بيكم، أنا ${teacherName}. أي استفسار عن الحضور أو النتائج كلّموني هنا.`}
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
            />
            <button
              type="button"
              className="nz-ghost-btn min-h-11 px-4"
              disabled={busy !== null}
              onClick={() => save("welcome", { welcome_message: welcome.trim() || null }, "رسالة الترحيب اتحفظت.")}
            >
              {busy === "welcome" ? "بيتحفظ..." : "احفظ رسالة الترحيب"}
            </button>
          </div>

          <div className="space-y-4 border-t border-[light-dark(#e2e8f4,#263453)] pt-5">
            <div>
              <h3 className="text-[0.9375rem] font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">قوالب رسائل الواتساب</h3>
              <p className="mt-1 text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
                اكتب قالبك لكل نوع رسالة، والمتغيرات بتتستبدل ببيانات الطالب قبل ما الرسالة
                تتفتح في واتسابك. القالب الفاضي معناه النص الافتراضي بتاع المنصة.
              </p>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
            {TEMPLATE_FIELDS.map((field) => (
              <label key={field.key} className="block space-y-1.5 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-3.5">
                <span className="text-sm font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{field.label}</span>
                <span className="block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{field.hint}</span>
                <textarea
                  value={templates[field.key] ?? ""}
                  onChange={(event) =>
                    setTemplates((prev) => ({ ...prev, [field.key]: event.target.value }))
                  }
                  rows={2}
                  maxLength={1000}
                  placeholder={field.placeholder}
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
                />
              </label>
            ))}
            </div>
            <button
              type="button"
              className="nz-btn nz-sm min-h-11 px-4"
              disabled={busy !== null}
              onClick={() =>
                save("templates", { message_templates: templates }, "قوالب الرسائل اتحفظت.")
              }
            >
              {busy === "templates" ? "بيتحفظ..." : "احفظ القوالب"}
            </button>
          </div>
        </div>
      )}

      {feedback ? (
        <p
          className={`${feedback.kind === "ok" ? "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]" : "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"} mt-4 px-3 py-2 text-sm`}
          role={feedback.kind === "ok" ? "status" : "alert"}
        >
          {feedback.text}
        </p>
      ) : null}
    </SectionCard>
  );
}
