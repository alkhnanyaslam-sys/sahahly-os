"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { ArrowLeft, Menu, Settings, X } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";
import BrandMark from "@/components/BrandMark";

export { SIDEBAR_ITEMS, type SidebarItem } from "@/components/dashboard/teacherSections";
import { SIDEBAR_ITEMS, type SidebarItem } from "@/components/dashboard/teacherSections";

/**
 * شريط المدرس الجانبي — نقل حرفي من الديمو العام v10 (.side):
 * كحلي متدرج كامل الارتفاع، logo-lock، وسم «لوحة المعلم»، عناصر
 * .nav-item بأيقونة 22px وبادج بنفسجي، فاصل قبل المدفوعات والإعدادات،
 * بطاقة side-promo، وصف المستخدم بأفاتار متدرج. التنقّل السفلي على
 * الموبايل كما في الديمو: الرئيسية/الطلاب/الحضور/التصحيح + المزيد.
 * لا مبدّل تجربة طالب/مدرس (خاص بالديمو)، والخروج الحقيقي بتأكيد في الإعدادات.
 */
const MOBILE_HREFS = ["/dashboard", "/dashboard/students", "/dashboard/attendance", "/dashboard/grading"];
const MOBILE_LABELS: Record<string, string> = {
  "/dashboard": "الرئيسية",
  "/dashboard/students": "الطلاب",
  "/dashboard/attendance": "الحضور",
  "/dashboard/grading": "التصحيح",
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

  const items = SIDEBAR_ITEMS.filter((item) => permissions.includes(item.permission));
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
          const Icon = item.icon;
          const active = isActive(item);
          const badge = badges[item.href] ?? 0;
          return (
            <Fragment key={item.href}>
              {DIVIDER_BEFORE.has(item.href) ? <div className="nz-nav-div" aria-hidden="true" /> : null}
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                title={item.label}
                aria-label={badge > 0 ? `${item.label} — ${toArabicDigits(badge)} بانتظارك` : item.label}
                aria-current={active ? "page" : undefined}
                className={`nz-nav-item${active ? " on" : ""}`}
              >
                <span className="nic">
                  <Icon size={20} strokeWidth={2} aria-hidden="true" />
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
          اكتشف دليل البدء
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="nz-side-user">
        <span className="avatar" aria-hidden="true">{initial}</span>
        <div className="min-w-0">
          <b className="truncate">{userName}</b>
          <span className="truncate">{roleLabel}</span>
        </div>
        <Link href="/dashboard/settings" onClick={() => setOpen(false)} className="nz-icon-btn ms-auto" title="الإعدادات" aria-label="الإعدادات">
          <Settings size={19} aria-hidden="true" />
        </Link>
        <Link href="/dashboard/settings" onClick={() => setOpen(false)} className="nz-icon-btn" title="تسجيل الخروج" aria-label="تسجيل الخروج من الإعدادات">
          <ArrowLeft size={19} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print sticky top-0 hidden w-64 shrink-0 lg:block">{nav}</aside>

      {open ? (
        <div className="no-print fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة المدرس">
          <button type="button" aria-label="إغلاق القائمة" className="absolute inset-0 bg-[#071a42]/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 right-0 w-72 max-w-[86%] shadow-pop">
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق القائمة" className="nz-icon-btn absolute left-2 top-3 z-10 text-[#cfe0ff]">
              <X size={18} aria-hidden="true" />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}

      <nav aria-label="تنقّل سريع" className="nz-bottom-nav no-print lg:hidden">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item);
          const badge = badges[item.href] ?? 0;
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "on" : undefined}>
              <span className="bic">
                <Icon size={22} strokeWidth={2} aria-hidden="true" />
              </span>
              {MOBILE_LABELS[item.href] ?? item.label.split(" ")[0]}
              {badge > 0 ? <span className="badge">{toArabicDigits(badge)}</span> : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} aria-label="فتح كل الصفحات">
          <span className="bic">
            <Menu size={22} strokeWidth={2} aria-hidden="true" />
          </span>
          المزيد
        </button>
      </nav>
    </>
  );
}
