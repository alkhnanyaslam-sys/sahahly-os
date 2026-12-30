"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { StudentNotification } from "@/lib/notifications";

/** تنبيه على الشاشة لأي إشعار مدرس/كويز/فيديو جديد. */
export default function StudentNotificationToast() {
  const [items, setItems] = useState<StudentNotification[]>([]);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/student/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { items?: StudentNotification[] };
      setItems(data.items ?? []);
    } catch { /* الإشعار يظهر في المحاولة التالية */ }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 20000);
    window.addEventListener("focus", load);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);
  async function dismiss(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    await fetch("/api/student/notifications/read", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [id] }),
    }).catch(() => null);
  }
  const item = items[0];
  if (!item) return null;
  const context = [item.teacherName, item.subject, item.groupName].filter(Boolean).join(" — ");
  return (
    <aside role="alert" aria-live="polite" style={{ position: "fixed", insetInline: "1rem", bottom: "1rem", zIndex: 90, maxWidth: 560, marginInline: "auto", background: "var(--d-card, #fff)", color: "inherit", border: "2px solid var(--d-blue, #1457e6)", borderRadius: 18, padding: "1rem", boxShadow: "0 18px 50px rgba(0,0,0,.28)" }}>
      {context ? <p style={{ fontWeight: 800, marginBottom: ".25rem" }}>{context}</p> : null}
      <b>{item.title}</b>
      <p style={{ margin: ".35rem 0 .8rem" }}>{item.body}</p>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
        <Link href={item.actionUrl || "/student/notifications"} className="btn sm" style={{ textDecoration: "none" }} onClick={() => void dismiss(item.id)}>افتح دلوقتي</Link>
        <button type="button" className="btn line sm" onClick={() => void dismiss(item.id)}>تمام</button>
      </div>
    </aside>
  );
}
