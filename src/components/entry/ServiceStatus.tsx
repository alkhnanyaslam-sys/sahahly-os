"use client";

import { useEffect, useState } from "react";
import {
  SUPPORT_HOURS_TEXT,
  SUPPORT_REPLY_TEXT,
  isSupportOpenNow,
} from "@/lib/support-hours";
import { DemoIcon } from "@/components/DemoIcon";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_HREF } from "@/lib/wa-link";

type Status =
  | { state: "loading" }
  | { state: "ok"; maintenanceMode: boolean; registrationEnabled: boolean }
  | { state: "error" };

/**
 * حالة الخدمة الحقيقية من /api/platform/status (إعدادات المنصة):
 * صيانة/تسجيل مقفول بيبانوا زي ما هما، وفشل الفحص بيبان فشل —
 * مفيش «كل حاجة شغالة» وهمية.
 */
export default function ServiceStatus({
  compact = false,
  variant = "pill",
  label: buttonLabel = "حالة الخدمة والدعم",
  className = "",
  listenShortcut = false,
}: {
  listenShortcut?: boolean;
  compact?: boolean;
  /** ghost: زر الديمو الشبحي + نافذة yStatusModal بحالة حقيقية. */
  variant?: "pill" | "ghost";
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState<boolean | null>(null);

  useEffect(() => {
    const update = () => setSupportOpen(isSupportOpenNow());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    if (!listenShortcut) return;
    const onOpen = () => setOpen(true);
    window.addEventListener("nazemly:open-status", onOpen);
    return () => window.removeEventListener("nazemly:open-status", onOpen);
  }, [listenShortcut]);

  useEffect(() => {
    let alive = true;
    fetch("/api/platform/status", { signal: AbortSignal.timeout(8000) })
      .then(async (res) => {
        if (!res.ok) throw new Error("status");
        const body = (await res.json()) as {
          maintenanceMode?: boolean;
          registrationEnabled?: boolean;
        };
        if (alive) {
          setStatus({
            state: "ok",
            maintenanceMode: body.maintenanceMode === true,
            registrationEnabled: body.registrationEnabled !== false,
          });
        }
      })
      .catch(() => {
        if (alive) setStatus({ state: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);

  const label =
    status.state === "loading"
      ? "بنفحص حالة الخدمة…"
      : status.state === "error"
        ? "مقدرناش نتحقق من حالة الخدمة دلوقتي"
        : status.maintenanceMode
          ? "المنصة تحت الصيانة مؤقتًا"
          : status.registrationEnabled
            ? "الخدمة شغالة والتسجيل مفتوح"
            : "الخدمة شغالة والتسجيل مقفول مؤقتًا";

  const tone =
    status.state === "ok" && !status.maintenanceMode
      ? "text-accent"
      : status.state === "loading"
        ? "text-ink-muted"
        : "text-warning-700 dark:text-warning-100";


  if (variant === "ghost") {
    const ok = status.state === "ok" && !status.maintenanceMode;
    const cards: Array<[string, string]> = [
      ["المنصة", "شغالة على الهاتف والتابلت واللابتوب والكمبيوتر."],
      ["تسجيل الدخول والجلسة", "الدخول بالبريد أو جوجل مع كود التحقق، والجلسة بتتحفظ على نفس الجهاز."],
      ["بنك الأسئلة والاختبارات", "التدريب والامتحانات ومراجعة الأخطاء من بنك الأسئلة المصنف."],
      ["الشات والمساعد", "مساعد الطالب والمدرس بيرد من منهجك وبياناتك."],
      ["لوحة المالك", "الإشعارات والإعلانات وإدارة الحسابات والباقات من دخول المالك المنفصل."],
      ["التثبيت على الشاشة الرئيسية", "متاح بخطوات المتصفح، وزر تلقائي لو المتصفح عرضه."],
    ];
    return (
      <>
        <button
          type="button"
          className={`nz-ghost-btn ${className}`}
          aria-label="حالة الخدمة ومواعيد الدعم"
          onClick={() => setOpen(true)}
        >
          <span
            className="nz-status-dot"
            aria-hidden="true"
            style={ok ? undefined : { background: "#f2a93b", boxShadow: "0 0 0 4px rgba(242,169,59,.18)" }}
          />{" "}
          {buttonLabel}
        </button>
        {open ? (
          <div
            className="fixed inset-0 z-[190] grid place-items-center overflow-y-auto bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="حالة خدمة نظملي"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-[820px] rounded-[20px] bg-surface p-6 text-ink shadow-raised"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="flex items-center gap-2 text-lg font-extrabold">
                <span className="nz-status-dot" aria-hidden="true" /> حالة خدمة نظملي
              </h3>
              <p role="status" className="mt-2 leading-[1.85] text-ink-muted">
                <b className="text-ink">حالة الخدمة: {label}.</b>
                <br />
                <span className="text-sm">
                  الحالة دي مقروءة فعليًا من إعدادات المنصة لحظة فتح النافذة، مش نص ثابت.
                </span>
              </p>
              <div className="nz-grid">
                {cards.map(([title, body]) => (
                  <div className="nz-stat-card" key={title}>
                    <b>
                      <span className="nz-status-dot" aria-hidden="true" />
                      {title}{" "}
                      <span className="nz-pill nz-green">{ok ? "يعمل" : "راجع الحالة فوق"}</span>
                    </b>
                    <p>{body}</p>
                  </div>
                ))}
              </div>
              <h3 className="mt-2 text-base font-extrabold">الدعم والتواصل</h3>
              <div className="mt-3 space-y-2 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <span className="text-ink-muted">ساعات الدعم</span>
                  <b>{SUPPORT_HOURS_TEXT}</b>
                </p>
                <p className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <span className="text-ink-muted">حالة الدعم دلوقتي</span>
                  <b>
                    {supportOpen === null
                      ? "بنفحص…"
                      : supportOpen
                        ? `الدعم متاح الآن — ${SUPPORT_REPLY_TEXT}`
                        : `خارج ساعات الدعم — ابعت رسالتك و${SUPPORT_REPLY_TEXT}`}
                  </b>
                </p>
                <p className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <span className="text-ink-muted">بريد الدعم</span>
                  <b dir="ltr">nazmleyy.os@gmail.com</b>
                </p>
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-ink-muted">رقم واتساب الدعم</span>
                  <b dir="ltr">{SUPPORT_PHONE_DISPLAY}</b>
                </p>
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                ابعت اسمك وبريدك المسجل ووصف المشكلة عشان نرد أسرع.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a
                  className="nz-ghost-btn"
                  href={SUPPORT_WHATSAPP_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  دعم واتساب نظملي
                </a>
                <a
                  className="nz-ghost-btn"
                  href={`mailto:nazmleyy.os@gmail.com?subject=${encodeURIComponent("دعم نظملي")}`}
                >
                  إرسال بريد للدعم
                </a>
                <button
                  type="button"
                  className="nz-ghost-btn"
                  onClick={() => void navigator.clipboard?.writeText("nazmleyy.os@gmail.com")}
                >
                  نسخ بريد الدعم
                </button>
                <a className="nz-ghost-btn" href="/faq">
                  الأسئلة الشائعة
                </a>
                <button
                  type="button"
                  className="nz-btn"
                  style={{ marginInlineStart: "auto" }}
                  onClick={() => setOpen(false)}
                >
                  تمام
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <p
      role="status"
      aria-live="polite"
      className={`inline-flex min-h-11 items-center gap-2 rounded-pill border border-line bg-surface px-3.5 text-caption font-bold ${tone} ${compact ? "" : "shadow-[0_4px_0_rgb(var(--line-strong))]"}`}
    >
      {status.state === "error" || (status.state === "ok" && status.maintenanceMode) ? (
        <DemoIcon name="alert" size={15} />
      ) : (
        <DemoIcon name="activity" size={15} />
      )}
      حالة الخدمة: {label}
    </p>
  );
}
