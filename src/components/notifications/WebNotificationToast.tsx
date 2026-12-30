"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WebNotification } from "@/app/api/notifications/feed/route";

type Role = "student" | "teacher" | "owner";

const CENTER: Record<Role, string> = {
  student: "/student/notifications",
  teacher: "/dashboard/notifications",
  owner: "/owner/notifications",
};

const TONES: Record<WebNotification["tone"], { accent: string; soft: string; icon: string }> = {
  teacher: { accent: "#1457e6", soft: "#e7efff", icon: "👨‍🏫" },
  platform: { accent: "#7c3aed", soft: "#f1eaff", icon: "📣" },
  quiz: { accent: "#d97706", soft: "#fff3d6", icon: "📝" },
  video: { accent: "#db2777", soft: "#ffe4f1", icon: "▶️" },
  support: { accent: "#dc2626", soft: "#ffe4e4", icon: "🆘" },
  activation: { accent: "#059669", soft: "#d9f7ec", icon: "✅" },
};

function ago(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (!Number.isFinite(minutes) || minutes < 1) return "دلوقتي";
  if (minutes < 60) return `من ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `من ${hours} ساعة`;
  return `من ${Math.floor(hours / 24)} يوم`;
}

/**
 * تنبيه ويب موحّد ومميز لكل دور: المصدر والنوع والإجراء ظاهرين قبل
 * العنوان، وزر واحد واضح. الإغلاق للطالب/المدرس تعليم كمقروء،
 * وللمالك تأجيل مؤقت بس لأن المهمة لسه مفتوحة.
 */
export default function WebNotificationToast({ role }: { role: Role }) {
  const pathname = usePathname();
  const [items, setItems] = useState<WebNotification[]>([]);
  const [snoozed, setSnoozed] = useState<string[]>([]);
  useEffect(() => {
    try {
      setSnoozed(JSON.parse(window.sessionStorage.getItem(`nz-notif-snoozed-${role}`) || "[]") as string[]);
    } catch { /* مفيش تأجيل محفوظ */ }
  }, [role]);

  const load = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    try {
      const response = await fetch(`/api/notifications/feed?role=${role}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { items?: WebNotification[] };
      setItems(data.items ?? []);
    } catch {
      /* المحاولة الجاية بعد ٢٥ ثانية */
    }
  }, [role]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 25000);
    window.addEventListener("focus", load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const visible = useMemo(() => items.filter((item) => !snoozed.includes(item.id)), [items, snoozed]);
  const item = visible[0];
  if (!item || pathname === CENTER[role]) return null;
  const tone = TONES[item.tone];

  async function dismiss(id: string) {
    setItems((prev) => prev.filter((row) => row.id !== id));
    if (role === "owner") {
      const next = [...new Set([...snoozed, id])];
      setSnoozed(next);
      try {
        window.sessionStorage.setItem(`nz-notif-snoozed-${role}`, JSON.stringify(next));
      } catch { /* التأجيل للجلسة الحالية بس */ }
    }
    await fetch("/api/notifications/feed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role, ids: [id] }),
    }).catch(() => null);
  }

  return (
    <aside
      role="alert"
      aria-live="polite"
      className="nz-web-notif nz-magic-spot"
      style={{ ["--nz-notif-accent" as string]: tone.accent, ["--nz-notif-soft" as string]: tone.soft }}
    >
      <span className="nz-web-notif-icon" aria-hidden="true">{tone.icon}</span>
      <div className="nz-web-notif-body">
        <div className="nz-web-notif-meta">
          <b>{item.sourceLabel}</b>
          <span>{item.kindLabel}</span>
          <time dateTime={item.createdAt}>{ago(item.createdAt)}</time>
          {visible.length > 1 ? <span className="nz-web-notif-more">+{visible.length - 1} كمان</span> : null}
        </div>
        <strong>{item.title}</strong>
        <p>{item.body}</p>
        <div className="nz-web-notif-actions">
          <Link href={item.actionUrl} onClick={() => void dismiss(item.id)}>{item.actionLabel} ←</Link>
          <button type="button" onClick={() => void dismiss(item.id)}>{role === "owner" ? "بعدين" : "تمام، فهمت"}</button>
        </div>
      </div>
      <button type="button" className="nz-web-notif-x" aria-label="إخفاء الإشعار" onClick={() => void dismiss(item.id)}>×</button>
    </aside>
  );
}
