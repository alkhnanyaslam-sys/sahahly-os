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
      <div className="empty-state">
        <p className="text-sm font-semibold text-ink">مفيش إشعارات لحد دلوقتي</p>
        <p className="text-sm leading-7">أي رسالة من مدرسك هتظهر هنا.</p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.id}
          className={`card p-4 ${item.readAt ? "" : "border-line-strong"}`}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-bold text-ink">{item.title}</h2>
            {!item.readAt ? (
              <span className="badge-sky shrink-0">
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
                className="btn-secondary px-3 text-xs"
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
