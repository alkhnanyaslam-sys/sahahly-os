"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type Surface = "assessment" | "video" | "bank_quiz" | "exam_round";

/**
 * حماية ويب واقعية: إخفاء عند الخروج/فقدان التركيز، منع نسخ واختصارات
 * داخل الصفحة، كشف PrintScreen لو المتصفح سلّمه، وتوثيق الحدث.
 * المتصفح لا يملك FLAG_SECURE ولا يمنع تصوير الشاشة بهاتف آخر.
 */
export default function SensitiveScreenGuard({
  surface,
  resourceId,
  label = "المحتوى محمي",
  children,
}: {
  surface: Surface;
  resourceId?: string;
  label?: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  const [warning, setWarning] = useState("");
  const lastSent = useRef<Record<string, number>>({});

  useEffect(() => {
    const report = (eventType: string) => {
      const now = Date.now();
      if (now - (lastSent.current[eventType] ?? 0) < 5000) return;
      lastSent.current[eventType] = now;
      void fetch("/api/student/protection-event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ surface, resourceId, eventType }),
        keepalive: true,
      }).catch(() => undefined);
    };
    const onVisibility = () => {
      const isHidden = document.visibilityState === "hidden";
      setHidden(isHidden);
      if (isHidden) report("hidden");
    };
    const onBlur = () => { setHidden(true); report("blur"); };
    const onFocus = () => setHidden(false);
    const block = (event: Event, type: string, message?: string) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
      report(type);
      if (message) setWarning(message);
    };
    const onCopy = (event: ClipboardEvent) => block(event, "copy", "النسخ مقفول في الشاشة المحمية.");
    const onContext = (event: MouseEvent) => block(event, "context_menu");
    const onDrag = (event: DragEvent) => block(event, "copy");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "PrintScreen") {
        setHidden(true);
        setWarning("اتسجلت محاولة تصوير شاشة. المحتوى اتخفى مؤقتًا.");
        report("print_screen");
        window.setTimeout(() => setHidden(false), 2500);
        return;
      }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && ["p", "s", "u"].includes(key)) {
        event.preventDefault();
        setWarning("الطباعة والحفظ مقفولين في الشاشة المحمية.");
        report("shortcut");
      }
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) report("fullscreen_exit");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("dragstart", onDrag);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("dragstart", onDrag);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [surface, resourceId]);

  return (
    <div style={{ position: "relative" }} onContextMenu={(e) => e.preventDefault()}>
      <div style={hidden ? { filter: "blur(18px)", pointerEvents: "none", userSelect: "none" } : undefined} aria-hidden={hidden}>
        {children}
      </div>
      {hidden ? (
        <div role="alert" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: "1rem", fontWeight: 800 }}>
          {label}: ارجع للشاشة عشان المحتوى يظهر تاني.
        </div>
      ) : null}
      {warning ? <p role="alert" className="alert-error" style={{ marginTop: ".6rem" }}>{warning}</p> : null}
    </div>
  );
}
