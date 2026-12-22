"use client";

import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import { formatDateTimeAr } from "@/lib/utils";
import { whatsappUrl } from "@/lib/whatsapp-link";
import type { StudentNotification } from "@/lib/notifications";

/** يعرض الإشعارات ويعلّمها مقروءة بمجرد فتح الصفحة. */
export default function NotificationList({
  items,
  teacher,
}: {
  items: StudentNotification[];
  teacher: { name: string; phone: string } | null;
}) {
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
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">{formatDateTimeAr(item.createdAt)}</p>
            {teacher?.phone && whatsappUrl(teacher.phone, `بخصوص إشعار «${item.title}»`) ? (
              <a
                href={whatsappUrl(teacher.phone, `بخصوص إشعار «${item.title}»`)!}
                target="_blank"
                rel="noreferrer"
                className="tap gap-1 rounded-pill border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
              >
                <MessageCircle size={13} aria-hidden="true" />
                كلّم المدرس على واتساب
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
