"use client";

import { useEffect } from "react";
import { Bell, BellRing, MessageCircle } from "lucide-react";
import { EmptyState, ToneTile } from "@/components/student/StudentUI";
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
      <EmptyState icon={Bell} tone="blue" title="مفيش إشعارات لحد دلوقتي" description="أي رسالة من مدرسك هتظهر هنا." />
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.id}
          className={`card-dense flex gap-3 p-4 ${item.readAt ? "" : "border-line-strong"}`}
          style={item.readAt ? undefined : { backgroundColor: "var(--primary-soft)" }}
        >
          <ToneTile icon={item.readAt ? Bell : BellRing} tone={item.readAt ? "blue" : "teal"} />
          <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-extrabold text-ink">{item.title}</h2>
            {!item.readAt ? (
              <span className="badge-teal shrink-0">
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
          </div>
        </li>
      ))}
    </ul>
  );
}
