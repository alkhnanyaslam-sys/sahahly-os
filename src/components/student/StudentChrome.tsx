"use client";

import "@/components/magic/magic.css";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  STUDENT_SECTIONS,
  isSectionActive,
} from "@/components/student/StudentSections";
import DemoIcon, { DemoLogoLock } from "@/components/student/DemoIcon";
import StudentQuickSearch from "@/components/student/StudentQuickSearch";
import StudentSignOut from "@/components/student/StudentSignOut";
import Footer from "@/components/Footer";
import ModalPortal from "@/components/ModalPortal";

/**
 * غلاف الطالب منقول حرفيًا من ديمو v10:
 * studentShell = shell + sidebar(logoLock + role-tag + nav-items بفواصل
 * قبل المعسكر وملفي + side-promo + side-user) + main(appTop + body)
 * + bottomNav(النهاردة/بنك/موادي/أخطائي/المزيد) + x-fab الشات العائم.
 * فروق موثقة: مفيش demo-switch (تبديل طالب/مدرس تجريبي) ولا سلسلة
 * مذاكرة وهمية في الهيدر؛ الخروج بتأكيد ويرجع للاندنج.
 */
export default function StudentChrome({
  fullName,
  email,
  gradeName,
  trackName,
  googlePending,
  needsSecondLanguage = false,
  bell,
  planLabel,
  mistakesDue = 0,
  unread = 0,
  subjects = [],
  children,
}: {
  fullName: string;
  email: string | null;
  gradeName?: string | null;
  trackName?: string | null;
  googlePending: boolean;
  /** طالب حالي بلا لغة ثانية: يُطلب منه الاختيار عند أول دخول. */
  needsSecondLanguage?: boolean;
  bell?: ReactNode;
  planLabel?: string | null;
  mistakesDue?: number;
  unread?: number;
  subjects?: string[];
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const isAuthPage =
    pathname.startsWith("/student/login") ||
    pathname.startsWith("/student/signup") ||
    pathname.startsWith("/student/auth") ||
    pathname.startsWith("/student/onboarding");

  useEffect(() => {
    if (googlePending && !isAuthPage) {
      router.replace("/student/auth/callback?verify=1");
    }
  }, [googlePending, isAuthPage, router]);

  useEffect(() => {
    // ترحيل آمن: الحالي بلا لغة ثانية يروح خطوة اختيارها بس،
    // جلسته قائمة وحسابه مش مقفول.
    if (needsSecondLanguage && !isAuthPage) {
      router.replace("/student/onboarding");
    }
  }, [needsSecondLanguage, isAuthPage, router]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  if (isAuthPage) return <>{children}</>;

  function toggleDark() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    setDark(next);
  }

  const showFab = pathname !== "/student/chat" && !pathname.startsWith("/student/quiz/");
  const initial = fullName.trim().charAt(0) || "ن";
  const profileLine =
    gradeName && trackName
      ? `${gradeName} • ${trackName}`
      : gradeName ?? trackName ?? email ?? "لوحة الطالب";
  const bottomItems = STUDENT_SECTIONS.filter((s) =>
    ["/student/today", "/student/bank", "/student/material", "/student/mistakes"].includes(s.href)
  );

  return (
    <>
      <div className="shell fade-in">
        <aside className="side" aria-label="أقسام نظملي">
          <Link href="/student/today" aria-label="نظملي — النهاردة" style={{ textDecoration: "none" }}>
            <DemoLogoLock />
          </Link>
          <span className="role-tag">لوحة الطالب</span>
          <nav aria-label="أقسامك">
            {STUDENT_SECTIONS.map((section) => {
              const active = isSectionActive(pathname, section.href);
              const divider =
                section.href === "/student/billing";
              return (
                <span key={section.href} style={{ display: "contents" }}>
                  {divider ? <div className="nav-div" /> : null}
                  <Link
                    href={section.href}
                    title={section.label}
                    aria-label={section.label}
                    aria-current={active ? "page" : undefined}
                    className={`nav-item nz-magic-spot${active ? " on nz-magic-shine" : ""}`}
                    style={{ textDecoration: "none" }}
                  >
                    <span className="nic">
                      <DemoIcon name={section.demoIcon} />
                    </span>
                    {section.label}
                    {section.href === "/student/mistakes" && mistakesDue > 0 ? (
                      <span className="badge num">{mistakesDue}</span>
                    ) : section.href === "/student/notifications" && unread > 0 ? (
                      <span className="badge num">{unread}</span>
                    ) : null}
                  </Link>
                </span>
              );
            })}
          </nav>
          <div className="side-promo nz-magic-spot">
            <h4>
              <DemoIcon name="crown" /> اشتراكك الحالي
            </h4>
            <p>خطة «{planLabel ?? "مجاني"}» — كل موادك مفتوحة.</p>
            <Link href="/student/billing" className="btn sm nz-magic-shine" style={{ textDecoration: "none" }}>
              إدارة الاشتراك <DemoIcon name="arrow" />
            </Link>
          </div>
          <div className="side-user">
            <span className="avatar" aria-hidden="true">{initial}</span>
            <div style={{ minWidth: 0 }}>
              <b>{fullName}</b>
              <span>{profileLine}</span>
              {email ? (
                <span className="x-side-email" dir="ltr">{email}</span>
              ) : null}
            </div>
            <Link
              href="/student/profile"
              className="icon-btn"
              title="ملفي الدراسي"
              aria-label="ملفي الدراسي"
              style={{ marginInlineStart: "auto" }}
            >
              <DemoIcon name="gear" />
            </Link>
            <StudentSignOut variant="icon" />
          </div>
          <Link
            href="/?explore=1"
            className="nav-item"
            style={{ marginTop: ".55rem", textDecoration: "none" }}
            title="عن المنصة"
          >
            <span className="nic">
              <DemoIcon name="spark" />
            </span>
            عن المنصة
          </Link>
        </aside>

        <main className="main">
          <div className="app-top">
            <span className="top-chip">
              <DemoIcon name="grad" />
              <span>
                <b>{gradeName ?? "لوحة الطالب"}</b>
                <span>{trackName ?? "رحلة تعلّمك، خطوة خطوة"}</span>
              </span>
            </span>
            <StudentQuickSearch subjects={subjects} />
            <Link
              href="/student/quiz/new"
              className="btn sm"
              style={{ background: "var(--d-navy)", boxShadow: "none", textDecoration: "none" }}
            >
              <DemoIcon name="plus" /> كويز جديد
            </Link>
            {bell}
            <Link href="/student/chat" className="icon-btn" aria-label="نظملي" title="نظملي — مساعدك الشخصي">
              <DemoIcon name="help" />
            </Link>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleDark}
              aria-label="تبديل الوضع الليلي"
              aria-pressed={dark}
              title="الوضع الليلي"
            >
              <DemoIcon name="clock" />
            </button>
          </div>
          {children}
          <Footer variant="compact" />
        </main>
      </div>

      <nav className="bottom-nav nz-magic-dock" aria-label="تنقّل الطالب">
        {bottomItems.map((section) => {
          const active = isSectionActive(pathname, section.href);
          return (
            <Link
              key={section.href}
              href={section.href}
              aria-label={section.label}
              aria-current={active ? "page" : undefined}
              className={active ? "on" : undefined}
              style={{ textDecoration: "none" }}
            >
              <span className="bic">
                <DemoIcon name={section.demoIcon} />
              </span>
              {section.label.split(" ")[0]}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog">
          <span className="bic">
            <DemoIcon name="menu" />
          </span>
          المزيد
        </button>
      </nav>

      {moreOpen ? (
        <ModalPortal scopeClass="student-exact" onClose={() => setMoreOpen(false)}>
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="كل أقسام المنصة"
          onClick={() => setMoreOpen(false)}
        >
          {/* open-sheet الديمو حرفيًا: عنوان + عدد الأقسام + شبكة أزرار
              .sheet-grid button.on + زر عن المنصة */}
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3>كل أقسام المنصة</h3>
            <p className="muted small" style={{ marginBottom: "1rem" }}>
              {STUDENT_SECTIONS.length} أقسام رئيسية — وكل قسم جواه تبويباته
            </p>
            <div className="sheet-grid">
              {STUDENT_SECTIONS.map((section) => {
                const active = isSectionActive(pathname, section.href);
                return (
                  <button
                    key={section.href}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    className={active ? "on" : undefined}
                    onClick={() => {
                      setMoreOpen(false);
                      router.push(section.href);
                    }}
                  >
                    <span className="sic">
                      <DemoIcon name={section.demoIcon} />
                    </span>
                    {section.label}
                  </button>
                );
              })}
            </div>
            <Link
              href="/?explore=1"
              className="btn line block"
              style={{ marginTop: "1rem", textDecoration: "none" }}
              onClick={() => setMoreOpen(false)}
            >
              <DemoIcon name="spark" /> عن المنصة — الشرح التعريفي
            </Link>
          </div>
        </div>
        </ModalPortal>
      ) : null}

      {showFab ? (
        <Link
          href="/student/chat"
          className="x-fab student nz-floatable"
          aria-label="نظملي"
          title="نظملي — مساعدك الشخصي"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-192.png" alt="" width={34} height={34} style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover" }} />
        </Link>
      ) : null}
    </>
  );
}
