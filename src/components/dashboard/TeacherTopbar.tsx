"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronLeft, QrCode } from "lucide-react";
import { SIDEBAR_ITEMS } from "@/components/dashboard/teacherSections";
import TeacherSearch from "@/components/dashboard/TeacherSearch";
import ThemeToggle from "@/components/ThemeToggle";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { toArabicDigits } from "@/lib/utils";

/**
 * هيدر المدرس الكحلي الكامل (الديمو المعتمد): مسار الصفحة، بحث حقيقي،
 * حضور QR، إشعارات بعدّادها، ليلي، إتاحة، وحساب يفتح الإعدادات.
 * على الموبايل الشريط الكحلي في Sidebar يقوم بنفس الدور.
 */
export default function TeacherTopbar({
  userName,
  roleLabel,
  permissions,
  badges = {},
}: {
  userName: string;
  roleLabel: string;
  permissions: string[];
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();
  const current =
    SIDEBAR_ITEMS.filter((item) =>
      item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
    ).sort((a, b) => b.href.length - a.href.length)[0] ??
    (pathname.startsWith("/dashboard/notifications")
      ? { href: "/dashboard/notifications", label: "الإشعارات" }
      : pathname.startsWith("/dashboard/exam-generator")
        ? { href: "/dashboard/exam-generator", label: "مولّد الامتحانات الموازية" }
        : SIDEBAR_ITEMS[0]);
  const notificationsBadge =
    (badges["/dashboard/grading"] ?? 0) + (badges["/dashboard/join-requests"] ?? 0);
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "م";
  const canAttendance = permissions.includes("attendance.scan");

  return (
    <div className="no-print sticky top-0 z-30 hidden bg-[var(--navy)] text-white lg:block">
      <div className="mx-auto flex min-h-16 w-full max-w-[88rem] items-center gap-4 px-8 py-2">
        <nav aria-label="مسار الصفحة" className="flex shrink-0 items-center gap-1.5 text-sm">
          <Link href="/dashboard" className="font-bold text-white/60 transition-colors hover:text-white">
            لوحة المدرس
          </Link>
          {current.href !== "/dashboard" ? (
            <>
              <ChevronLeft size={15} aria-hidden="true" className="shrink-0 text-white/40" />
              <span className="max-w-44 truncate font-extrabold text-white" aria-current="page">
                {current.label}
              </span>
            </>
          ) : null}
        </nav>

        <TeacherSearch permissions={permissions} />

        <div className="flex shrink-0 items-center gap-1.5">
          {canAttendance ? (
            <Link href="/dashboard/attendance" className="btn-teal px-3.5 py-2 text-[0.8125rem]">
              <QrCode size={16} aria-hidden="true" />
              سجّل الحضور
            </Link>
          ) : null}
          <Link
            href="/dashboard/notifications"
            aria-label={notificationsBadge > 0 ? `الإشعارات — ${toArabicDigits(notificationsBadge)} بانتظارك` : "الإشعارات"}
            className="relative flex size-11 items-center justify-center rounded-control text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Bell size={19} aria-hidden="true" />
            {notificationsBadge > 0 ? (
              <span className="absolute -left-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-pill bg-[var(--amber)] px-1 py-0.5 text-[10px] font-extrabold tabular-nums text-[#0c1a36]">
                {toArabicDigits(notificationsBadge)}
              </span>
            ) : null}
          </Link>
          <ThemeToggle hideLabel className="border-transparent bg-transparent px-2 text-white/85 hover:bg-white/10 hover:text-white" />
          <AccessibilitySettings className="border-transparent bg-transparent px-2 text-white/85 hover:bg-white/10 hover:text-white" />
          <Link
            href="/dashboard/settings"
            aria-label={`حساب ${userName} — الإعدادات`}
            className="mr-1 flex items-center gap-2.5 rounded-control border-r border-white/15 py-1 pr-3 transition-colors hover:bg-white/[0.07]"
          >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-xs font-extrabold text-white">
              {initials}
            </span>
            <span className="hidden min-w-0 xl:block">
              <span className="block max-w-40 truncate text-sm font-extrabold leading-5 text-white">{userName}</span>
              <span className="block max-w-40 truncate text-xs leading-4 text-white/55">{roleLabel}</span>
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
