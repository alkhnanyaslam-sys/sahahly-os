"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { cn, toArabicDigits } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import TeacherSearch from "@/components/dashboard/TeacherSearch";

export { SIDEBAR_ITEMS, type SidebarItem } from "@/components/dashboard/teacherSections";
import { SIDEBAR_ITEMS, type SidebarItem } from "@/components/dashboard/teacherSections";

/** صفحات التنقّل السفلي على الموبايل (الأكثر استخدامًا كل يوم). */
const MOBILE_HREFS = ["/dashboard", "/dashboard/students", "/dashboard/attendance", "/dashboard/assessments"];
const MOBILE_LABELS: Record<string, string> = {
  "/dashboard": "الرئيسية",
  "/dashboard/students": "الطلاب",
  "/dashboard/attendance": "الحضور",
  "/dashboard/assessments": "التقييمات",
};

interface SidebarProps {
  userName: string;
  roleLabel: string;
  /** الصلاحيات المسموحة للمستخدم الحالي (تُحسب في الخادم). */
  permissions: string[];
  /** أعداد بانتظار المدرس، مفتاحها مسار الصفحة. */
  badges?: Record<string, number>;
}

export default function Sidebar({ userName, roleLabel, permissions, badges = {} }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const items = SIDEBAR_ITEMS.filter((item) => permissions.includes(item.permission));
  const mobileItems = MOBILE_HREFS.map((href) => items.find((item) => item.href === href)).filter(
    (item): item is SidebarItem => Boolean(item)
  );
  const notificationsBadge =
    (badges["/dashboard/grading"] ?? 0) + (badges["/dashboard/join-requests"] ?? 0);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function isActive(item: SidebarItem): boolean {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const initials = userName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "م";

  const nav = (
    <div className="sidebar-navy flex h-full flex-col">
      <Link
        href="/dashboard"
        onClick={() => setOpen(false)}
        className="flex items-center gap-3 px-5 pb-4 pt-5"
        aria-label="نظملي — الرئيسية"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-white/[0.08] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]">
          <BrandMark className="h-[24px] w-[24px]" />
        </span>
        <span className="flex flex-col items-start justify-center leading-none">
          <span className="text-lg font-extrabold tracking-tight text-white">نظملي</span>
          <span dir="ltr" lang="en" className="mt-1 font-latin text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">
            NAZEMLY · TEACHER
          </span>
        </span>
      </Link>

      <nav aria-label="قائمة لوحة تحكم المدرس" className="flex-1 overflow-y-auto px-3 pb-4">
        <ul className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const badge = badges[item.href] ?? 0;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-sm font-semibold text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white",
                    active && "bg-[var(--primary)] font-extrabold text-white shadow-[0_4px_0_#1e40af] hover:bg-[var(--primary)]"
                  )}
                >
                  <Icon size={18} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {badge > 0 ? (
                    <span className="inline-flex min-w-6 items-center justify-center rounded-pill bg-[var(--amber)] px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-[#0c1a36]">
                      {toArabicDigits(badge)}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-white/10 p-3">
        <Link
          href="/dashboard/settings"
          onClick={() => setOpen(false)}
          className="flex items-center gap-3 rounded-control bg-white/[0.06] px-3 py-2.5 transition-colors hover:bg-white/[0.1]"
          aria-label={`حساب ${userName} — الإعدادات`}
        >
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-xs font-extrabold text-white">
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-extrabold text-white">{userName}</span>
            <span className="block truncate text-xs text-white/50">{roleLabel}</span>
          </span>
          <Settings size={17} aria-hidden="true" className="shrink-0 text-white/60" />
        </Link>
        <p className="px-2 pt-2.5 text-[11px] leading-5 text-white/40">
          تسجيل الخروج وتبديل الحساب من الإعدادات.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* شريط علوي كحلي على الموبايل: بحث وإشعارات وليلي وقائمة */}
      <div className="no-print sticky top-0 z-40 bg-[var(--navy)] text-white lg:hidden">
        <div className="flex h-14 items-center justify-between gap-1 px-3">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 text-white" aria-label="نظملي — الرئيسية">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[0.625rem] bg-white/[0.08]">
              <BrandMark className="h-[20px] w-[20px]" />
            </span>
            <span className="truncate text-base font-extrabold tracking-tight">نظملي</span>
          </Link>
          <div className="flex shrink-0 items-center gap-0.5">
            <TeacherSearch permissions={permissions} compact />
            <Link
              href="/dashboard/notifications"
              aria-label={notificationsBadge > 0 ? `الإشعارات — ${toArabicDigits(notificationsBadge)} بانتظارك` : "الإشعارات"}
              className="relative flex size-11 items-center justify-center rounded-control text-white/85 hover:bg-white/10 hover:text-white"
            >
              <Bell size={19} aria-hidden="true" />
              {notificationsBadge > 0 ? (
                <span className="absolute -left-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-pill bg-[var(--amber)] px-1 py-0.5 text-[10px] font-extrabold tabular-nums text-[#0c1a36]">
                  {toArabicDigits(notificationsBadge)}
                </span>
              ) : null}
            </Link>
            <ThemeToggle hideLabel className="border-transparent bg-transparent px-2 text-white/85 hover:bg-white/10 hover:text-white" />
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="فتح القائمة"
              aria-expanded={open}
              className="flex size-11 items-center justify-center rounded-control text-white hover:bg-white/10"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* الشريط الجانبي الكحلي كامل الارتفاع على الشاشات الكبيرة */}
      <aside className="no-print sticky top-0 hidden h-dvh w-[17rem] shrink-0 lg:block">{nav}</aside>

      {/* درج الموبايل */}
      {open ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة المدرس">
          <button
            type="button"
            aria-label="إغلاق القائمة"
            className="absolute inset-0 bg-[var(--navy)]/60"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[86%] shadow-pop">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق القائمة"
              className="absolute left-2 top-3 z-10 flex size-11 items-center justify-center rounded-control text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X size={18} aria-hidden="true" />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}

      {/* تنقّل سفلي للموبايل: أهم 4 صفحات + القائمة الكاملة */}
      <nav
        aria-label="تنقّل سريع"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const badge = badges[item.href] ?? 0;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-bold text-ink-muted",
                    active && "text-[var(--primary-hover)]"
                  )}
                >
                  {active ? <span className="absolute inset-x-4 top-0 h-0.5 rounded-pill bg-[var(--primary)]" aria-hidden="true" /> : null}
                  <span className="relative">
                    <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
                    {badge > 0 ? (
                      <span className="absolute -left-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-pill bg-[var(--amber)] px-1 text-[10px] font-extrabold tabular-nums text-[#0c1a36]">
                        {toArabicDigits(badge)}
                      </span>
                    ) : null}
                  </span>
                  {MOBILE_LABELS[item.href] ?? item.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="فتح كل الصفحات"
              className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-bold text-ink-muted"
            >
              <Menu size={20} strokeWidth={2.2} aria-hidden="true" />
              الكل
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
