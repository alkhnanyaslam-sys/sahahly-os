"use client";

import "@/components/magic/magic.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { toArabicDigits } from "@/lib/utils";
import BrandMark from "@/components/BrandMark";

export { SIDEBAR_ITEMS, TEACHER_GROUPS, type SidebarItem } from "@/components/dashboard/teacherSections";
import { TEACHER_GROUPS, teacherGroupForPath, type SidebarItem } from "@/components/dashboard/teacherSections";

/**
 * شريط المدرس الجانبي — نقل حرفي من الديمو العام v10 (.side):
 * كحلي متدرج كامل الارتفاع، logo-lock، وسم «لوحة المعلم»، عناصر
 * .nav-item بأيقونة 22px وبادج بنفسجي، فاصل قبل المدفوعات والإعدادات،
 * بطاقة side-promo، وصف المستخدم بأفاتار متدرج. التنقّل السفلي على
 * الموبايل كما في الديمو: الرئيسية/الطلاب/الحضور/التصحيح + المزيد.
 * لا مبدّل تجربة طالب/مدرس (خاص بالديمو)، والخروج الحقيقي بتأكيد في الإعدادات.
 */
const MOBILE_HREFS = ["/dashboard", "/dashboard/students", "/dashboard/attendance", "/dashboard/assessments"];
const MOBILE_LABELS: Record<string, string> = {
  "/dashboard": "الرئيسية",
  "/dashboard/students": "الطلاب",
  "/dashboard/attendance": "الحضور",
  "/dashboard/assessments": "التقييمات",
};
const DIVIDER_BEFORE = new Set(["/dashboard/payments", "/dashboard/settings"]);

interface SidebarProps {
  userName: string;
  roleLabel: string;
  permissions: string[];
  badges?: Record<string, number>;
}

export default function Sidebar({ userName, roleLabel, permissions, badges = {} }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const items = TEACHER_GROUPS.filter((item) =>
    permissions.includes(item.permission) ||
    (item.tabs ?? []).some((tab) => permissions.includes(tab.permission))
  ).map((item) => {
    if (permissions.includes(item.permission)) return item;
    const first = (item.tabs ?? []).find((tab) => permissions.includes(tab.permission));
    return first ? { ...item, href: first.href } : item;
  });
  const mobileItems = MOBILE_HREFS.map((href) => items.find((item) => item.href === href || (item.tabs ?? []).some((tab) => tab.href === href))).filter(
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
    return teacherGroupForPath(pathname)?.label === item.label;
  }
  function badgeFor(item: SidebarItem): number {
    const paths = [item.href, ...(item.aliases ?? []), ...(item.tabs ?? []).map((t) => t.href)];
    return [...new Set(paths)].reduce((sum, path) => sum + (badges[path] ?? 0), 0);
  }

  const initial = userName.replace(/^أستاذ\s*/, "").trim().charAt(0) || "ن";

  const nav = (
    <div className="nz-side">
      <Link href="/dashboard" onClick={() => setOpen(false)} className="nz-logo-lock" aria-label="نظملي — الرئيسية">
        <BrandMark className="h-[38px] w-[38px] shrink-0" />
        <span className="lt">
          <b>نظملي</b>
          <span dir="ltr" lang="en">NAZEMLY</span>
        </span>
      </Link>
      <span className="nz-role-tag">لوحة المعلم</span>
      <nav aria-label="قائمة لوحة تحكم المدرس">
        {items.map((item) => {
          const active = isActive(item);
          const badge = badgeFor(item);
          return (
            <Fragment key={item.href}>
              {DIVIDER_BEFORE.has(item.href) ? <div className="nz-nav-div" aria-hidden="true" /> : null}
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                title={item.label}
                aria-label={badge > 0 ? `${item.label} — ${toArabicDigits(badge)} بانتظارك` : item.label}
                aria-current={active ? "page" : undefined}
                className={`nz-nav-item nz-magic-spot${active ? " on nz-magic-shine" : ""}`}
              >
                <span className="nic">
                  <DemoIcon name={item.icon} size={22} />
                </span>
                {item.label}
                {badge > 0 ? <span className="badge">{toArabicDigits(badge)}</span> : null}
              </Link>
            </Fragment>
          );
        })}
      </nav>
      <div className="nz-side-promo">
        <h4>مساحة عمل منظمة</h4>
        <p>لمتابعة طلابك بسهولة، خطوة بخطوة.</p>
        <Link href="/dashboard/reports" onClick={() => setOpen(false)} className="promo-btn">
          اكتشف دليل البدء <DemoIcon name="arrow" size={16} />
        </Link>
      </div>
      <div className="nz-side-user">
        <span className="avatar" aria-hidden="true">{initial}</span>
        <div className="min-w-0">
          <b className="truncate">{userName}</b>
          <span className="truncate">{roleLabel}</span>
        </div>
        <Link href="/dashboard/settings" onClick={() => setOpen(false)} className="nz-icon-btn ms-auto" title="الإعدادات" aria-label="الإعدادات">
          <DemoIcon name="gear" size={19} />
        </Link>
        <Link href="/dashboard/settings" onClick={() => setOpen(false)} className="nz-icon-btn" title="تسجيل الخروج" aria-label="تسجيل الخروج من الإعدادات">
          <DemoIcon name="arrow" size={19} />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print sticky top-0 hidden w-64 shrink-0 lg:block">{nav}</aside>

      {open ? (
        <div className="no-print fixed inset-0 z-[190] lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة المدرس">
          <button type="button" aria-label="إغلاق القائمة" className="absolute inset-0 bg-[#071a42]/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[86%] shadow-[0_18px_44px_-16px_rgba(10,30,70,.45)]">
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق القائمة" className="nz-icon-btn absolute left-2 top-3 z-10 text-[#cfe0ff]">
              <DemoIcon name="x" size={18} />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}

      <nav aria-label="تنقّل سريع" className="nz-bottom-nav nz-magic-dock no-print lg:hidden">
        {mobileItems.map((item) => {
          const active = isActive(item);
          const badge = badgeFor(item);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "on" : undefined}>
              <span className="bic">
                <DemoIcon name={item.icon} size={22} />
              </span>
              {MOBILE_LABELS[item.href] ?? item.label.split(" ")[0]}
              {badge > 0 ? <span className="badge">{toArabicDigits(badge)}</span> : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} aria-label="فتح كل الصفحات">
          <span className="bic">
            <DemoIcon name="menu" size={22} />
          </span>
          المزيد
        </button>
      </nav>
    </>
  );
}
