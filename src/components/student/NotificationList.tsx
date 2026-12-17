"use client";

import { useEffect } from "react";
import { formatDateTimeAr } from "@/lib/utils";
import type { StudentNotification } from "@/lib/notifications";

/** يعرض الإشعارات ويعلّمها مقروءة بمجرد فتح الصفحة. */
export default function NotificationList({ items }: { items: StudentNotification[] }) {
  useEffect(() => {
    if (items.some((item) => !item.readAt)) {
      void fetch("/api/student/notifications/read", { method: "POST" });
    }
  }, [items]);

  if (items.length === 0) {
    return (
      <p className="rounded-card border border-line bg-surface-muted px-4 py-6 text-center text-sm text-ink-muted">
        مفيش إشعارات لحد دلوقتي.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.id}
          className={`rounded-card border p-4 ${
            item.readAt ? "border-line bg-white" : "border-sky-200 bg-sky-50/60"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-bold text-ink">{item.title}</h2>
            {!item.readAt ? (
              <span className="rounded-pill bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white">
                جديد
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm leading-7 text-ink-soft">{item.body}</p>
          <p className="mt-2 text-xs text-ink-muted">{formatDateTimeAr(item.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}
