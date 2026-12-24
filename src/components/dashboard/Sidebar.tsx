"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {BarChart3, BookOpen, ClipboardCheck, ClipboardList, FileCheck2, FileStack, LayoutDashboard, LogOut, Menu, NotebookPen, QrCode, Settings, Users, UserPlus, Wallet, X, type LucideIcon, Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn, toArabicDigits } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";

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
    href: "/dashboard/billing",
    label: "اشتراكي والتفعيل",
    icon: Wallet,
    permission: "billing.manage",
    section: "الحساب",
  },
  {
    href: "/dashboard/growth",
    label: "نمو طلابي والعمولات",
    icon: QrCode,
    permission: "billing.manage",
    section: "الحساب",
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
    label: "اعمل ورقة أسئلة",
    icon: FileStack,
    permission: "exam_generator.use",
    section: "الأدوات",
  },
  {
    href: "/dashboard/bank-entry",
    label: "بنك الأسئلة",
    icon: BookOpen,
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
      await supabase.auth.signOut({ scope: "local" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const nav = (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-white">
      <Link
        href="/dashboard"
        onClick={() => setOpen(false)}
        className="flex items-center gap-2.5 border-b border-white/10 px-5 py-4"
      >
        <span className="flex size-9 items-center justify-center rounded-control bg-white/10 text-white">
          <BrandMark className="h-[20px] w-[20px]" />
        </span>
        <span className="flex flex-col items-start justify-center leading-none">
          <span className="text-[15px] font-extrabold tracking-tight text-white">نظملي</span>
          <span dir="ltr" lang="en" className="mt-[3px] font-latin text-[10px] font-semibold uppercase tracking-[0.2em] text-white/50">
            NAZEMLY
          </span>
        </span>
      </Link>

      <nav aria-label="قائمة لوحة التحكم" className="flex-1 overflow-y-auto px-3 py-4">
        {Array.from(new Set(items.map((item) => item.section))).map((section) => (
          <div key={section} className="mb-4 last:mb-0">
            <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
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
                          "flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white",
                          active && "bg-white/10 font-bold text-white shadow-[inset_3px_0_0_0_#38BDF8]"
                        )}
                      >
                        <Icon size={18} aria-hidden="true" />
                        <span className="flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {badge > 0 ? (
                            <span className="badge badge-warning px-1.5 tabular-nums">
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

      <div className="border-t border-white/10 p-3">
        <div className="px-3 pb-3">
          <p className="truncate text-sm font-bold text-white">{userName}</p>
          <p className="text-xs text-white/55">{roleLabel}</p>
        </div>
        <ThemeToggle className="mb-2 w-full justify-start bg-transparent text-white/80 hover:bg-white/10 hover:text-white" />
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut size={18} aria-hidden="true" />
          {signingOut ? "بيخرج..." : "تسجيل الخروج"}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="no-print sticky top-0 z-40 flex h-14 items-center justify-between bg-[#0B1F3A] px-4 text-white lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 text-white">
          <BrandMark className="h-[22px] w-[22px]" />
          <span className="text-[15px] font-extrabold tracking-tight">نظملي</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle className="px-2 text-white/85 hover:bg-white/10" />
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="فتح القائمة"
            className="flex size-11 items-center justify-center rounded-control border border-white/20 text-white"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      <aside className="no-print hidden w-64 shrink-0 bg-[#0B1F3A] lg:sticky lg:top-0 lg:block lg:h-screen">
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
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[85%] overflow-y-auto bg-[#0B1F3A] shadow-pop">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق القائمة"
              className="absolute left-2 top-2 flex size-11 items-center justify-center rounded-control text-white/70 hover:bg-white/10 hover:text-white"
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
