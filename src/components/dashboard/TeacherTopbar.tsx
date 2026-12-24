"use client";

import Link from "next/link";
import { Bell, CalendarDays, CircleHelp, Plus } from "lucide-react";
import TeacherSearch from "@/components/dashboard/TeacherSearch";
import ThemeToggle from "@/components/ThemeToggle";
import { toArabicDigits } from "@/lib/utils";

/**
 * الشريط العلوي للمدرس — نقل حرفي من appTop(true) في الديمو v10:
 * شريحة اليوم، بحث أبيض Ctrl+K، زر «إجراء سريع»، جرس بنقطة، مساعدة.
 * فرق موثق: الجرس يفتح إشعارات المدرس الحقيقية (في الديمو يفتح طلبات
 * الانضمام) حتى لا تموت وظيفة الإشعارات، وزر الليلي مضاف كأيقونة.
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
  const notificationsBadge =
    (badges["/dashboard/grading"] ?? 0) + (badges["/dashboard/join-requests"] ?? 0);
  const weekday = new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(new Date());
  const canAssessments = permissions.includes("assessments.manage");

  return (
    <div className="nz-app-top no-print">
      <span className="nz-top-chip">
        <CalendarDays size={22} aria-hidden="true" />
        <span>
          <b>{weekday}</b>
          <span>حصة اليوم — {roleLabel}</span>
        </span>
      </span>
      <TeacherSearch permissions={permissions} />
      {canAssessments ? (
        <Link href="/dashboard/assessments" className="btn btn-primary min-h-0 px-5 py-2 text-[0.9rem]">
          <Plus size={17} aria-hidden="true" />
          إجراء سريع
        </Link>
      ) : null}
      <Link
        href="/dashboard/notifications"
        aria-label={notificationsBadge > 0 ? `الإشعارات — ${toArabicDigits(notificationsBadge)} بانتظارك` : "الإشعارات"}
        className="nz-icon-btn"
      >
        <Bell size={20} aria-hidden="true" />
        {notificationsBadge > 0 ? <span className="dot" aria-hidden="true" /> : null}
      </Link>
      <ThemeToggle hideLabel className="nz-icon-btn border-transparent bg-transparent px-0" />
      <Link href="/dashboard/settings" aria-label={`المساعدة وإعدادات ${userName}`} className="nz-icon-btn">
        <CircleHelp size={20} aria-hidden="true" />
      </Link>
    </div>
  );
}
