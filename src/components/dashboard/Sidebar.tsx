"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  Menu,
  NotebookPen,
  QrCode,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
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

/**
 * ترتيب الديمو: العمل اليومي، ثم الطلاب، ثم الأدوات، ثم الحساب.
 * كل قسم أيقونته الخطية الخاصة — مفيش أيقونة مكررة لصفحتين.
 */
export const SIDEBAR_ITEMS: SidebarItem[] = [
  { href: "/dashboard", label: "الرئيسية", icon: LayoutDashboard, exact: true, permission: "dashboard.view", section: "العمل اليومي" },
  { href: "/dashboard/attendance", label: "الحضور والغياب", icon: QrCode, permission: "attendance.scan", section: "العمل اليومي" },
  { href: "/dashboard/grading", label: "مراجعة التصحيح", icon: ClipboardCheck, permission: "grading.review", section: "العمل اليومي" },
  { href: "/dashboard/notifications", label: "الإشعارات", icon: Bell, permission: "students.manage", section: "العمل اليومي" },
  { href: "/dashboard/students", label: "الطلاب والمجموعات", icon: Users, permission: "students.manage", section: "الطلاب" },
  { href: "/dashboard/join-requests", label: "طلبات التقديم", icon: UserPlus, permission: "students.manage", section: "الطلاب" },
  { href: "/dashboard/payments", label: "المدفوعات", icon: Wallet, permission: "payments.manage", section: "الطلاب" },
  { href: "/dashboard/reports", label: "تقارير أولياء الأمور", icon: FileCheck2, permission: "analytics.view", section: "الطلاب" },
  { href: "/dashboard/assessments", label: "الواجبات والامتحانات", icon: ClipboardList, permission: "assessments.manage", section: "الأدوات" },
  { href: "/dashboard/analytics", label: "تحليل نقاط الضعف", icon: BarChart3, permission: "analytics.view", section: "الأدوات" },
  { href: "/dashboard/bank-entry", label: "بنك الأسئلة", icon: LibraryBig, permission: "exam_generator.use", section: "الأدوات" },
  { href: "/dashboard/bank-paper", label: "اعمل ورقة أسئلة", icon: FileText, permission: "exam_generator.use", section: "الأدوات" },
  { href: "/dashboard/exam-generator", label: "مولّد الامتحانات", icon: BookOpen, permission: "exam_generator.use", section: "الأدوات" },
  { href: "/dashboard/summaries", label: "مولّد الملخصات", icon: NotebookPen, permission: "summaries.use", section: "الأدوات" },
  { href: "/dashboard/billing", label: "اشتراكي والتفعيل", icon: CreditCard, permission: "billing.manage", section: "الحساب" },
  { href: "/dashboard/growth", label: "نمو طلابي والعمولات", icon: TrendingUp, permission: "billing.manage", section: "الحساب" },
  { href: "/dashboard/settings", label: "الإعدادات وواتسابي", icon: Settings, permission: "payments.manage", section: "الحساب" },
];

/** صفحات التنقّل السفلي على الموبايل (الأكثر استخدامًا كل يوم). */
const MOBILE_HREFS = ["/dashboard", "/dashboard/attendance", "/dashboard/grading", "/dashboard/students"];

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
  const [askSignOut, setAskSignOut] = useState<"logout" | "switch" | null>(null);

  const items = SIDEBAR_ITEMS.filter((item) => permissions.includes(item.permission));
  const sections = Array.from(new Set(items.map((item) => item.section)));
  const mobileItems = MOBILE_HREFS.map((href) => items.find((item) => item.href === href)).filter(
    (item): item is SidebarItem => Boolean(item)
  );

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

  const initials = userName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "م";

  const nav = (
    <div className="sidebar-navy flex h-full flex-col">
      <Link
        href="/dashboard"
        onClick={() => setOpen(false)}
        className="flex items-center gap-3 px-5 pb-4 pt-5"
        aria-label="نظملي — الرئيسية"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-[var(--navy)] text-white ring-1 ring-white/20">
          <BrandMark className="h-[22px] w-[22px]" />
        </span>
        <span className="flex flex-col items-start justify-center leading-none">
          <span className="text-lg font-extrabold tracking-tight text-white">نظملي</span>
          <span dir="ltr" lang="en" className="mt-1 font-latin text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">
            NAZEMLY · TEACHER
          </span>
        </span>
      </Link>

      <nav aria-label="قائمة لوحة تحكم المدرس" className="flex-1 overflow-y-auto px-3 pb-4">
        {sections.map((section) => (
          <div key={section} className="mb-5 last:mb-0">
            <p className="px-3 pb-2 text-[11px] font-extrabold tracking-wide text-white/40">{section}</p>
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
                          "flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-sm font-semibold text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white",
                          active && "bg-[var(--primary)] font-extrabold text-white shadow-[0_3px_0_#1e40af] hover:bg-[var(--primary)]"
                        )}
                      >
                        <Icon size={18} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {badge > 0 ? (
                          <span className="inline-flex min-w-6 items-center justify-center rounded-pill bg-[var(--warning)] px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-white">
                            {toArabicDigits(badge)}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-control bg-white/[0.06] px-3 py-2.5">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-xs font-extrabold text-white">
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-extrabold text-white">{userName}</span>
            <span className="block truncate text-xs text-white/50">{roleLabel}</span>
          </span>
        </div>
        <div className="mt-2 flex items-center gap-1">
          <ThemeToggle className="min-h-11 flex-1 justify-center border-transparent bg-transparent text-white/80 hover:bg-white/[0.07] hover:text-white" />
          <button
            type="button"
            onClick={() => setAskSignOut("logout")}
            disabled={signingOut}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-white/75 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-60"
          >
            <LogOut size={17} aria-hidden="true" />
            {signingOut ? "بيخرج..." : "تسجيل الخروج"}
          </button>
          <button
            type="button"
            onClick={() => setAskSignOut("switch")}
            disabled={signingOut}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-white/75 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-60"
          >
            تبديل حساب
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {askSignOut ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="teacher-signout-title">
          <div className="modal max-w-sm">
            <h2 id="teacher-signout-title" className="text-lg font-extrabold text-ink">
              {askSignOut === "switch" ? "تبدّل الحساب؟" : "تخرج من الحساب؟"}
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              هترجع لصفحة دخول المدرس، وجلستك على الجهاز ده هتتقفل. بياناتك وفصلك محفوظين زي ما هما.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setAskSignOut(null);
                  void handleSignOut();
                }}
                disabled={signingOut}
                className="btn-danger w-full px-5"
              >
                <LogOut size={16} aria-hidden="true" />
                {askSignOut === "switch" ? "نعم، بدّل الحساب" : "نعم، اخرج"}
              </button>
              <button type="button" onClick={() => setAskSignOut(null)} className="btn-secondary w-full px-5">
                لا، رجّعني
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* شريط علوي كحلي على الموبايل */}
      <div className="no-print sticky top-0 z-40 flex h-14 items-center justify-between bg-[var(--navy)] px-4 text-white lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2.5 text-white" aria-label="نظملي — الرئيسية">
          <span className="flex size-8 items-center justify-center rounded-[0.625rem] bg-[var(--primary)] text-white">
            <BrandMark className="h-[18px] w-[18px]" />
          </span>
          <span className="text-base font-extrabold tracking-tight">نظملي</span>
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggle className="border-transparent bg-transparent px-2 text-white/85 hover:bg-white/10 hover:text-white" />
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
                      <span className="absolute -left-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-pill bg-[var(--warning)] px-1 text-[10px] font-extrabold tabular-nums text-white">
                        {toArabicDigits(badge)}
                      </span>
                    ) : null}
                  </span>
                  {item.href === "/dashboard" ? "الرئيسية" : item.href === "/dashboard/attendance" ? "الحضور" : item.href === "/dashboard/grading" ? "التصحيح" : "الطلاب"}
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
