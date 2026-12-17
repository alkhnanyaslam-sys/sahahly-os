"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";

/**
 * تشغيل إشعارات المتصفح: بيسجّل عامل الخدمة، وبياخد المفتاح العام من السيرفر،
 * وبيسجّل الجهاز. الحالة بتتقرا من المتصفح نفسه مش من الداتابيز.
 */
export default function PushToggle() {
  const [state, setState] = useState<"unknown" | "off" | "on" | "unsupported">("unknown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setState("unsupported");
      return;
    }
    navigator.serviceWorker.getRegistration().then(async (registration) => {
      const sub = await registration?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    });
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("المتصفح رفض الإشعارات. تقدر تسمح بها من إعدادات الموقع.");
        return;
      }
      const keyResponse = await fetch("/api/push/key");
      const keyPayload = (await keyResponse.json().catch(() => null)) as { key?: string } | null;
      if (!keyPayload?.key) {
        setError("الإشعارات مش متظبطة على السيرفر دلوقتي.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyPayload.key,
      });

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!response.ok) {
        setError("مقدرناش نسجّل الجهاز. جرّب تاني.");
        return;
      }
      setState("on");
    } catch {
      setError("حصلت مشكلة في تشغيل الإشعارات.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setState("off");
    } catch {
      setError("مقدرناش نقفل الإشعارات.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "unsupported") {
    return (
      <p className="text-xs leading-6 text-ink-muted">
        المتصفح ده مش بيدعم إشعارات المتصفح. استخدم كروم أو سافاري على الموبايل.
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-white px-4 py-3">
      <p className="text-sm font-bold text-ink">تنبيهات المتصفح</p>
      <p className="mt-1 text-xs leading-6 text-ink-muted">
        خلي التنبيه يوصلك على الموبايل أو الكمبيوتر حتى لو الموقع مقفول.
      </p>
      {error ? <p className="mt-1 text-xs font-semibold text-danger-700">{error}</p> : null}
      <button
        type="button"
        onClick={state === "on" ? disable : enable}
        disabled={busy || state === "unknown"}
        className={state === "on" ? "btn-secondary mt-2 px-3 py-1.5" : "btn-primary mt-2 px-3 py-1.5"}
      >
        {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : state === "on" ? <BellOff size={14} aria-hidden="true" /> : <Bell size={14} aria-hidden="true" />}
        {state === "on" ? "اقفل التنبيهات" : "شغّل التنبيهات"}
      </button>
    </div>
  );
}
