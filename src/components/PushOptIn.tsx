"use client";

import { useEffect, useState } from "react";

/**
 * تفعيل إشعارات الويب بموافقة صريحة فقط: لا طلب إذن عند فتح الصفحة،
 * الإذن يُطلب بضغطة المستخدم على «تفعيل» وحدها. أحداث حقيقية فقط
 * (نتيجة/واجب/إعلان) وكل فئة قابلة للإيقاف، والإلغاء يحذف الاشتراك
 * من الخادم والمتصفح معًا.
 */

type Prefs = {
  notify_result: boolean;
  notify_homework: boolean;
  notify_announcement: boolean;
};

type State =
  | "loading"
  | "unsupported"
  | "not-configured"
  | "denied"
  | "off"
  | "on"
  | "busy";

const PREF_LABELS: { key: keyof Prefs; label: string }[] = [
  { key: "notify_result", label: "نتيجة جديدة اتعتمدت" },
  { key: "notify_homework", label: "واجب أو اختبار جديد من مدرسك" },
  { key: "notify_announcement", label: "إعلان من المنصة أو مدرسك" },
];

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export default function PushOptIn() {
  const [state, setState] = useState<State>("loading");
  const [prefs, setPrefs] = useState<Prefs>({
    notify_result: true,
    notify_homework: true,
    notify_announcement: true,
  });
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("unsupported");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        // الـ endpoint قدرة وصول للجهاز: في هيدر مش في رابط بيتلوّج.
        const response = await fetch("/api/push/subscribe", {
          credentials: "include",
          headers: existing ? { "x-push-endpoint": existing.endpoint } : undefined,
        });
        const data = (await response.json()) as {
          configured?: boolean;
          subscribed?: boolean;
          prefs?: Prefs | null;
        };
        if (cancelled) return;
        if (!data.configured) {
          setState("not-configured");
          return;
        }
        if (Notification.permission === "denied") {
          setState("denied");
          return;
        }
        if (existing && data.subscribed) {
          if (data.prefs) setPrefs(data.prefs);
          setState("on");
        } else {
          setState("off");
        }
      } catch {
        if (!cancelled) setState("off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setState("busy");
    setMessage("");
    try {
      const configResponse = await fetch("/api/push/subscribe", {
        credentials: "include",
      });
      const config = (await configResponse.json()) as {
        configured?: boolean;
        publicKey?: string | null;
      };
      if (!config.configured || !config.publicKey) {
        setState("not-configured");
        return;
      }
      // إذن المتصفح يُطلب هنا فقط، نتيجة ضغطة المستخدم الصريحة.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        setMessage("الإذن ما اتمنحش، فمفيش إشعارات هتوصلك على الجهاز ده.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      let createdHere = false;
      if (subscription) {
        // اشتراك قديم بمفتاح VAPID مختلف (تدوير مفاتيح) عمره ما هيستقبل:
        // نلغيه ونعمل اشتراك جديد بالمفتاح الحالي بدل حفظ اشتراك ميت.
        const currentKey = subscription.options.applicationServerKey;
        const wanted = urlBase64ToUint8Array(config.publicKey);
        const sameKey =
          currentKey !== null &&
          currentKey.byteLength === wanted.byteLength &&
          new Uint8Array(currentKey).every((byte, i) => byte === wanted[i]);
        if (!sameKey) {
          await subscription.unsubscribe().catch(() => false);
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey) as BufferSource,
        });
        createdHere = true;
      }
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...subscription.toJSON(), prefs }),
      });
      if (!response.ok) {
        // الحفظ فشل: ما نسيبش اشتراك متصفح يتيم الخادم ما يعرفوش.
        if (createdHere) await subscription.unsubscribe().catch(() => false);
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "مقدرناش نفعّل الإشعارات.");
      }
      setState("on");
      setMessage("اتفعّلت. هتوصلك بس أحداث حقيقية: نتيجة أو واجب أو إعلان.");
    } catch (error) {
      setState("off");
      setMessage(error instanceof Error ? error.message : "مقدرناش نفعّل الإشعارات. جرّب تاني.");
    }
  }

  async function disable() {
    setState("busy");
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const response = await fetch("/api/push/subscribe", {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        }).catch(() => null);
        if (!response?.ok) {
          // الخادم لسه عنده الاشتراك: ما ندّعيش الإلغاء ولا نقطع المتصفح.
          setState("on");
          setMessage("مقدرناش نلغي الاشتراك من الخادم. جرّب تاني.");
          return;
        }
        await existing.unsubscribe().catch(() => false);
      }
      setState("off");
      setMessage("اتلغت إشعارات الجهاز ده.");
    } catch {
      setState("on");
      setMessage("مقدرناش نلغي الاشتراك. جرّب تاني.");
    }
  }

  async function flipPref(key: keyof Prefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    // لسه مش مفعّل: الاختيار محلي وبيتبعت مع التفعيل نفسه،
    // فالمستخدم يختار فئاته قبل ما يوافق مش بعدها.
    if (state !== "on") return;
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (!existing) return;
      const response = await fetch("/api/push/subscribe", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: existing.endpoint, prefs: next }),
      });
      if (!response.ok) throw new Error("save failed");
    } catch {
      setPrefs(prefs);
      setMessage("مقدرناش نحفظ التفضيل. جرّب تاني.");
    }
  }

  return (
    <section
      aria-label="إشعارات الويب"
      style={{
        border: "1px solid light-dark(#e2e8f4,#263453)",
        borderRadius: "1rem",
        padding: "1rem",
        marginTop: "1rem",
        color: "light-dark(#0a1e46,#f2f6ff)",
      }}
    >
      <h3 style={{ margin: 0, fontSize: "1rem" }}>إشعارات الجهاز</h3>
      <p style={{ margin: ".4rem 0 0", fontSize: ".875rem", lineHeight: 1.8, color: "light-dark(#5d6d8c,#a9b8d2)" }}>
        تنبيه فوري على الجهاز ده بس لما يحصل حدث حقيقي: نتيجة اتعتمدت، واجب جديد،
        أو إعلان. مفيش رسائل تسويقية، وتقدر توقف أي نوع أو تلغي خالص في أي وقت.
      </p>

      {state === "loading" ? (
        <p style={{ marginTop: ".8rem", fontSize: ".875rem" }}>بنراجع حالة الإشعارات…</p>
      ) : state === "unsupported" ? (
        <p style={{ marginTop: ".8rem", fontSize: ".875rem", lineHeight: 1.8 }}>
          المتصفح ده مش بيدعم إشعارات الويب. على آيفون، ثبّت نظملي على الشاشة
          الرئيسية الأول وبعدين فعّل من هنا.
        </p>
      ) : state === "not-configured" ? (
        <p style={{ marginTop: ".8rem", fontSize: ".875rem" }}>
          إشعارات الويب لسه مش مهيأة على المنصة.
        </p>
      ) : state === "denied" ? (
        <p style={{ marginTop: ".8rem", fontSize: ".875rem", lineHeight: 1.8 }}>
          الإشعارات محظورة من إعدادات المتصفح للموقع ده. اسمح بيها من إعدادات
          الموقع في المتصفح وبعدين ارجع فعّلها من هنا.
        </p>
      ) : (
        <>
          <div style={{ marginTop: ".8rem", display: "grid", gap: ".5rem" }}>
            {PREF_LABELS.map((item) => (
              <label
                key={item.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: ".6rem",
                  fontSize: ".9rem",
                  minHeight: "2.5rem",
                  cursor: state === "busy" ? "wait" : "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  disabled={state === "busy"}
                  onChange={() => void flipPref(item.key)}
                  style={{ width: "1.15rem", height: "1.15rem", accentColor: "#0e7c86" }}
                />
                {item.label}
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => void (state === "on" ? disable() : enable())}
            style={{
              marginTop: ".8rem",
              minHeight: "2.75rem",
              padding: ".6rem 1.4rem",
              borderRadius: "999px",
              border: "1px solid light-dark(#cbd8ec,#33456e)",
              background: state === "on" ? "transparent" : "#0e7c86",
              color: state === "on" ? "inherit" : "#ffffff",
              fontWeight: 700,
              cursor: state === "busy" ? "wait" : "pointer",
            }}
          >
            {state === "busy"
              ? "لحظة…"
              : state === "on"
                ? "إلغاء إشعارات الجهاز ده"
                : "تفعيل إشعارات الجهاز ده"}
          </button>
        </>
      )}
      {message ? (
        <p role="status" style={{ marginTop: ".7rem", fontSize: ".875rem", lineHeight: 1.8 }}>
          {message}
        </p>
      ) : null}
    </section>
  );
}
