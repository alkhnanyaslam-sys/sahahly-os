"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {BarChart3, BookOpen, ClipboardCheck, ClipboardList, FileCheck2, FileStack, LayoutDashboard, LogOut, Menu, NotebookPen, QrCode, Settings, Users, UserPlus, Wallet, X, type LucideIcon, Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { siteConfig } from "@/config/site";
import { cn, toArabicDigits } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";

export interface SidebarItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** يطابق المسار بالضبط فقط (للصفحة الرئيسية للوحة التحكم). */
  exact?: boolean;
  /** اسم الصلاحية المطلوبة؛ تُمرَّر قائمة الصلاحيات المسموحة من الخادم. */
  permission: string;
  /** مجموعة القائمة في الشريط الجانبي. */
  section: string;
}

export const SIDEBAR_ITEMS: SidebarItem[] = [
  {
    href: "/dashboard",
    label: "الرئيسية",
    icon: LayoutDashboard,
    exact: true,
    permission: "dashboard.view",
    section: "العمل اليومي",
  },
  {
    href: "/library",
    label: "مكتبة الوزارة",
    icon: BookOpen,
    permission: "dashboard.view",
    section: "الأدوات",
  },
  {
    href: "/dashboard/assessments",
    label: "الواجبات والامتحانات",
    icon: ClipboardList,
    permission: "assessments.manage",
    section: "الأدوات",
  },
  {
    href: "/dashboard/notifications",
    label: "الإشعارات",
    icon: Bell,
    permission: "students.manage",
    section: "العمل اليومي",
  },
  {
    href: "/dashboard/grading",
    label: "مراجعة التصحيح",
    icon: ClipboardCheck,
    permission: "grading.review",
    section: "العمل اليومي",
  },
  {
    href: "/dashboard/attendance",
    label: "الحضور والغياب",
    icon: QrCode,
    permission: "attendance.scan",
    section: "العمل اليومي",
  },
  {
    href: "/dashboard/students",
    label: "الطلاب والمجموعات",
    icon: Users,
    permission: "students.manage",
    section: "الطلاب",
  },
  {
    href: "/dashboard/join-requests",
    label: "طلبات التقديم",
    icon: UserPlus,
    permission: "students.manage",
    section: "الطلاب",
  },
  {
    href: "/dashboard/payments",
    label: "المدفوعات",
    icon: Wallet,
    permission: "payments.manage",
    section: "الطلاب",
  },
  {
    href: "/dashboard/reports",
    label: "التقارير الشهرية",
    icon: FileCheck2,
    permission: "analytics.view",
    section: "الطلاب",
  },
  {
    href: "/dashboard/settings",
    label: "الإعدادات",
    icon: Settings,
    permission: "payments.manage",
    section: "الحساب",
  },
  {
    href: "/dashboard/analytics",
    label: "تحليل نقاط الضعف",
    icon: BarChart3,
    permission: "analytics.view",
    section: "الأدوات",
  },
  {
    href: "/dashboard/exam-generator",
    label: "مولّد الامتحانات (تحت الصيانة)",
    icon: FileStack,
    permission: "exam_generator.use",
    section: "الأدوات",
  },
  {
    href: "/dashboard/bank-paper",
    label: "اعمل ورقة من البنك",
    icon: FileStack,
    permission: "exam_generator.use",
    section: "الأدوات",
  },
  {
    href: "/dashboard/bank-entry",
    label: "بنك الأسئلة",
    icon: FileStack,
    permission: "exam_generator.use",
    section: "الأدوات",
  },
  {
    href: "/dashboard/summaries",
    label: "مولّد الملخصات",
    icon: NotebookPen,
    permission: "summaries.use",
    section: "الأدوات",
  },
];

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
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const items = SIDEBAR_ITEMS.filter((item) => permissions.includes(item.permission));

  function isActive(item: SidebarItem): boolean {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const nav = (
    <div className="flex h-full flex-col">
      <Link
        href="/dashboard"
        onClick={() => setOpen(false)}
        className="flex items-center gap-2.5 border-b border-line px-5 py-4"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-[0.625rem] bg-sky-600 text-white">
          <BrandMark className="h-[20px] w-[20px]" />
        </span>
        <BrandLockup />
      </Link>

      <nav aria-label="قائمة لوحة التحكم" className="flex-1 overflow-y-auto px-3 py-4">
        {Array.from(new Set(items.map((item) => item.section))).map((section) => (
          <div key={section} className="mb-4 last:mb-0">
            <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
              {section}
            </p>
            <ul className="space-y-1">
              {items
                .filter((item) => item.section === section)
                .map((item) => {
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
                          "flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-semibold transition-colors duration-200 ease-smooth",
                          active
                            ? "bg-sky-50 font-bold text-sky-800 shadow-[inset_0_0_0_1px_rgba(2,132,199,0.16)]"
                            : "text-ink-soft hover:bg-surface-muted hover:text-ink"
                        )}
                      >
                        <Icon size={18} aria-hidden="true" />
                        <span className="flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {badge > 0 ? (
                            <span className="rounded-pill bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                              {toArabicDigits(badge)}
                            </span>
                          ) : null}
                        </span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="px-3 pb-3">
          <p className="truncate text-sm font-bold text-ink">{userName}</p>
          <p className="text-xs text-ink-muted">{roleLabel}</p>
        </div>
        <ThemeToggle className="mb-2 w-full justify-start bg-transparent" />
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-ink-soft transition-colors hover:bg-danger-50 hover:text-danger-600"
        >
          <LogOut size={18} aria-hidden="true" />
          {signingOut ? "بيخرج..." : "تسجيل الخروج"}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="no-print sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 text-sky-600">
          <BrandMark className="h-[22px] w-[22px]" />
          <BrandLockup />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle className="px-2" />
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="فتح القائمة"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink-soft"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      <aside className="no-print hidden w-64 shrink-0 border-l border-line bg-white lg:sticky lg:top-0 lg:block lg:h-screen">
        {nav}
      </aside>

      {open ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="إغلاق القائمة"
            className="absolute inset-0 bg-ink/40"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[85%] bg-white shadow-pop">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق القائمة"
              className="absolute left-3 top-3 flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
            >
              <X size={18} aria-hidden="true" />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}
    </>
  );
    }
