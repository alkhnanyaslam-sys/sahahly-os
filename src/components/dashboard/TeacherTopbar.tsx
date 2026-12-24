"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronLeft, QrCode } from "lucide-react";
import { SIDEBAR_ITEMS } from "@/components/dashboard/Sidebar";
import { AvatarInitials } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

/**
 * هيدر علوي نظيف داخل غلاف المدرس (سطح صلب بلا زجاجي):
 * مسار الصفحة الحالية، وإجراءات حقيقية (حضور QR، إشعارات بعدّادها)،
 * واسم المدرس. يظهر على الشاشات الكبيرة؛ الموبايل له شريطه الكحلي.
 */
export default function TeacherTopbar({
  userName,
  roleLabel,
  badges = {},
}: {
  userName: string;
  roleLabel: string;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();
  const current =
    SIDEBAR_ITEMS.filter((item) =>
      item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
    ).sort((a, b) => b.href.length - a.href.length)[0] ?? SIDEBAR_ITEMS[0];
  const notificationsBadge = badges["/dashboard/grading"] ?? 0;

  return (
    <div className="no-print sticky top-0 z-30 hidden border-b border-line bg-surface lg:block">
      <div className="mx-auto flex h-14 w-full max-w-[88rem] items-center justify-between gap-4 px-8">
        <nav aria-label="مسار الصفحة" className="flex min-w-0 items-center gap-1.5 text-sm">
          <Link href="/dashboard" className="font-bold text-ink-muted transition-colors hover:text-ink">
            لوحة المدرس
          </Link>
          {current.href !== "/dashboard" ? (
            <>
              <ChevronLeft size={15} aria-hidden="true" className="shrink-0 text-ink-muted" />
              <span className="truncate font-extrabold text-ink" aria-current="page">
                {current.label}
              </span>
            </>
          ) : null}
        </nav>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/attendance" className="btn-teal px-3.5 py-2 text-[0.8125rem]">
            <QrCode size={16} aria-hidden="true" />
            سجّل الحضور
          </Link>
          <Link
            href="/dashboard/grading"
            aria-label={notificationsBadge > 0 ? `مراجعة التصحيح — ${toArabicDigits(notificationsBadge)} ورقة بانتظارك` : "مراجعة التصحيح"}
            className="relative flex size-11 items-center justify-center rounded-control border border-line bg-surface text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <Bell size={18} aria-hidden="true" />
            {notificationsBadge > 0 ? (
              <span className="absolute -left-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-pill bg-[var(--warning)] px-1 py-0.5 text-[10px] font-extrabold tabular-nums text-white">
                {toArabicDigits(notificationsBadge)}
              </span>
            ) : null}
          </Link>
          <div className="mr-1 flex items-center gap-2.5 border-r border-line pr-3">
            <AvatarInitials name={userName} tone="teal" />
            <span className="hidden min-w-0 xl:block">
              <span className="block max-w-40 truncate text-sm font-extrabold leading-5 text-ink">{userName}</span>
              <span className="block max-w-40 truncate text-xs leading-4 text-ink-muted">{roleLabel}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
