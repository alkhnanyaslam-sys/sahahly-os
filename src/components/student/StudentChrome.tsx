"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bell, House, LayoutGrid, MessagesSquare, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SECTION_GROUPS,
  STUDENT_SECTIONS,
  isSectionActive,
} from "@/components/student/StudentSections";
import BrandMark from "@/components/BrandMark";
import ThemeToggle from "@/components/ThemeToggle";
import StudentQuickSearch from "@/components/student/StudentQuickSearch";

/**
 * غلاف الطالب الموحد (الديمو المعتمد): شريط جانبي كحلي كامل الارتفاع
 * (#0B1F3A) بأيقونات خطية ومجموعات واضحة على الشاشات الكبيرة، هيدر
 * علوي نظيف، وعلى الموبايل شريط تنقّل سفلي + درج «المزيد» فيه كل
 * الأقسام الـ13. زر مساعد المذاكرة عائم على كل الشاشات ما عدا الشات
 * وصفحة الحل المركّزة. صفحات الدخول/التسجيل/الرد بلا غلاف.
 */
export default function StudentChrome({
  fullName,
  email,
  googlePending,
  bell,
  children,
}: {
  fullName: string;
  email: string | null;
  /** دخول Google لسه ما أكّدش كود البريد: يرجع لخطوة الكود قبل أي قسم. */
  googlePending: boolean;
  /** جرس الإشعارات (مكوّن خادمي بيعدّ غير المقروء) يتحقن من التخطيط. */
  bell?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const isAuthPage =
    pathname.startsWith("/student/login") ||
    pathname.startsWith("/student/signup") ||
    pathname.startsWith("/student/auth");

  useEffect(() => {
    if (googlePending && !isAuthPage) {
      router.replace("/student/auth/callback?verify=1");
    }
  }, [googlePending, isAuthPage, router]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  if (isAuthPage) return <>{children}</>;

  const showFab = pathname !== "/student/chat" && !pathname.startsWith("/student/quiz/");
  const firstName = fullName.trim().split(" ")[0] ?? fullName;
  const initial = firstName.charAt(0) || "ط";
  const current = STUDENT_SECTIONS.find((section) => isSectionActive(pathname, section.href));

  const bottomNav = [
    { href: "/student", label: "الرئيسية", icon: House, active: pathname === "/student" },
    ...STUDENT_SECTIONS.filter((s) =>
      ["/student/today", "/student/bank", "/student/quiz/new"].includes(s.href)
    ).map((s) => ({
      href: s.href,
      label: s.href === "/student/quiz/new" ? "كويز" : s.label,
      icon: s.icon,
      active: isSectionActive(pathname, s.href),
    })),
  ];

  return (
    <div className="lg:ps-64">
      {/* الشريط الجانبي الكحلي — كامل الارتفاع */}
      <aside aria-label="أقسام نظملي" className="sidebar-navy fixed inset-y-0 start-0 z-30 hidden w-64 flex-col lg:flex">
        <Link href="/student" className="flex items-center gap-3 px-5 pb-4 pt-6">
          <span
            className="flex size-11 items-center justify-center rounded-card text-white"
            style={{ backgroundColor: "var(--primary)", boxShadow: "0 3px 0 #1e40af" }}
          >
            <BrandMark className="h-[22px] w-[22px]" />
          </span>
          <span className="min-w-0">
            <span className="block text-xl font-extrabold leading-6 text-white">نظملي</span>
            <span className="block truncate text-caption leading-5 text-white/65">
              رحلة تعلّمك، خطوة خطوة
            </span>
          </span>
        </Link>

        <nav aria-label="أقسامك" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <Link
            href="/student"
            aria-current={pathname === "/student" ? "page" : undefined}
            className="sidebar-navy-link"
          >
            <House size={18} aria-hidden="true" className="shrink-0" />
            لوحة الطالب
          </Link>
          {SECTION_GROUPS.map((group) => (
            <div key={group} className="mt-4">
              <p className="px-3 pb-1.5 text-[11px] font-extrabold tracking-wide text-white/45">
                {group}
              </p>
              <ul className="space-y-0.5">
                {STUDENT_SECTIONS.filter((section) => section.group === group).map((section) => {
                  const active = isSectionActive(pathname, section.href);
                  const Icon = section.icon;
                  return (
                    <li key={section.href}>
                      <Link
                        href={section.href}
                        aria-current={active ? "page" : undefined}
                        className="sidebar-navy-link"
                      >
                        <Icon size={18} aria-hidden="true" className="shrink-0" />
                        <span className="min-w-0 truncate">{section.label}</span>
                        {active ? (
                          <span aria-hidden="true" className="ms-auto size-1.5 shrink-0 rounded-full bg-white" />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-0.5 border-t border-white/10 px-3 py-3">
          <Link
            href="/student/notifications"
            aria-current={pathname.startsWith("/student/notifications") ? "page" : undefined}
            className="sidebar-navy-link"
          >
            <Bell size={18} aria-hidden="true" className="shrink-0" />
            الإشعارات
          </Link>
          <Link
            href="/student/profile"
            aria-current={
              pathname.startsWith("/student/profile") || pathname.startsWith("/student/track")
                ? "page"
                : undefined
            }
            className="sidebar-navy-link !min-h-0 py-2"
          >
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white"
              style={{ backgroundColor: "var(--secondary)" }}
            >
              {initial}
            </span>
            <span className="min-w-0">
              <span className="block truncate leading-5">{fullName}</span>
              {email ? (
                <span dir="ltr" className="block truncate text-left text-caption font-medium leading-4 text-white/55">
                  {email}
                </span>
              ) : (
                <span className="block text-caption font-medium leading-4 text-white/55">ملفي الدراسي</span>
              )}
            </span>
            <UserRound size={16} aria-hidden="true" className="ms-auto shrink-0 text-white/50" />
          </Link>
        </div>
      </aside>

      {/* الهيدر العلوي النظيف */}
      <header
        className="sticky top-0 z-20 border-b border-line"
        style={{ backgroundColor: "rgb(var(--surface) / 0.92)", backdropFilter: "blur(8px)" }}
      >
        <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-9 items-center justify-center rounded-control text-white lg:hidden"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <BrandMark className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-5 text-ink">
                {pathname === "/student" ? `أهلًا يا ${firstName}` : (current?.label ?? "نظملي")}
              </p>
              <p className="truncate text-caption leading-5 text-ink-muted">
                {pathname === "/student" ? "جاهز تكمل رحلتك النهاردة؟" : (current?.hint ?? "رحلة تعلّمك")}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <StudentQuickSearch />
            <ThemeToggle hideLabel className="!px-2.5" />
            {bell}
            <Link
              href="/student/profile"
              aria-label="ملفي الدراسي"
              className="flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface py-1 pe-3 ps-1 text-sm font-bold text-ink hover:bg-surface-muted"
            >
              <span
                aria-hidden="true"
                className="flex size-8 items-center justify-center rounded-full text-sm font-extrabold text-white"
                style={{ backgroundColor: "var(--secondary)" }}
              >
                {initial}
              </span>
              <span className="hidden max-w-28 truncate sm:inline">{firstName}</span>
            </Link>
          </div>
        </div>
      </header>

      {children}

      {/* تنقّل الموبايل السفلي */}
      <nav
        aria-label="تنقّل الطالب"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line lg:hidden"
        style={{ backgroundColor: "rgb(var(--surface) / 0.96)", backdropFilter: "blur(8px)" }}
      >
        <ul className="mx-auto grid max-w-md grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {bottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={item.active ? "page" : undefined}
                  className={cn(
                    "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-control text-[11px] font-bold",
                    item.active ? "" : "text-ink-muted"
                  )}
                  style={item.active ? { color: "var(--primary-hover)" } : undefined}
                >
                  <span
                    className="flex h-7 w-12 items-center justify-center rounded-full"
                    style={item.active ? { backgroundColor: "var(--primary-soft)" } : undefined}
                  >
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-control text-[11px] font-bold text-ink-muted"
            >
              <span className="flex h-7 w-12 items-center justify-center rounded-full">
                <LayoutGrid size={19} aria-hidden="true" />
              </span>
              المزيد
            </button>
          </li>
        </ul>
      </nav>

      {/* درج كل الأقسام على الموبايل */}
      {moreOpen ? (
        <div className="modal-backdrop lg:hidden" role="dialog" aria-modal="true" aria-label="كل أقسامك">
          <div className="modal max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-ink">كل أقسامك</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="اقفل"
                className="btn-ghost min-h-11 min-w-11 px-2"
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            {SECTION_GROUPS.map((group) => (
              <div key={group} className="mt-4">
                <p className="text-caption font-extrabold text-ink-muted">{group}</p>
                <ul className="mt-2 grid grid-cols-2 gap-2">
                  {STUDENT_SECTIONS.filter((section) => section.group === group).map((section) => {
                    const Icon = section.icon;
                    const active = isSectionActive(pathname, section.href);
                    return (
                      <li key={section.href}>
                        <Link
                          href={section.href}
                          aria-current={active ? "page" : undefined}
                          className="card-dense flex min-h-14 items-center gap-2.5"
                          style={active ? { backgroundColor: "var(--primary-soft)" } : undefined}
                        >
                          <Icon size={18} aria-hidden="true" className="shrink-0 text-ink-soft" />
                          <span className="min-w-0 text-sm font-bold leading-5 text-ink">{section.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
              <Link href="/student/notifications" className="btn-secondary px-3">
                <Bell size={16} aria-hidden="true" /> الإشعارات
              </Link>
              <Link href="/student/profile" className="btn-secondary px-3">
                <UserRound size={16} aria-hidden="true" /> ملفي الدراسي
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {showFab ? (
        <Link
          href="/student/chat"
          aria-label="افتح مساعد المذاكرة"
          className="fixed bottom-20 end-4 z-40 flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-extrabold text-white transition-transform hover:scale-[1.03] lg:bottom-6 lg:end-6"
          style={{ backgroundColor: "#0d9488", boxShadow: "0 3px 0 #0f766e, 0 12px 24px -12px rgba(13,148,136,.6)" }}
        >
          <MessagesSquare size={20} aria-hidden="true" />
          <span className="hidden sm:inline">مساعد المذاكرة</span>
        </Link>
      ) : null}
    </div>
  );
}
