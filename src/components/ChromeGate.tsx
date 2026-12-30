"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Footer from "@/components/Footer";
import { DemoIcon } from "@/components/DemoIcon";

/**
 * فوتر الديمو الكحلي للصفحات العامة المستقلة (الأسعار/الأسئلة/
 * الخصوصية/الشروط وغيرها). الرئيسية فوترها جوه لاندنج الديمو،
 * وشاشات الدخول/التأهيل ومناطق الشغل بلا فوتر تسويقي.
 */
const NO_FOOTER_PREFIXES = [
  "/student",
  "/dashboard",
  "/owner",
  "/teacher/auth",
  "/trial-ended",
];
const NO_FOOTER_PATHS = new Set([
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
]);

export default function ChromeGate({
  children,
  platformName,
}: {
  children: React.ReactNode;
  platformName?: string;
}) {
  const pathname = usePathname() ?? "/";
  const [ownerPreview, setOwnerPreview] = useState(false);
  useEffect(() => {
    try { setOwnerPreview(window.localStorage.getItem("nz_owner_preview") === "1"); }
    catch { setOwnerPreview(false); }
  }, [pathname]);
  useEffect(() => {
    // Spotlight يتبع المؤشر على البطاقات في كل الأدوار، بمستمع واحد
    // خفيف ومؤجل بإطار رسم؛ لا يعمل باللمس/تقليل الحركة/الامتحان.
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("(pointer: coarse)").matches ||
      pathname.startsWith("/student/quiz/") ||
      pathname.startsWith("/student/exam") ||
      pathname.startsWith("/student/homework/")
    ) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      if (!last) return;
      const target = (last.target as Element | null)?.closest?.(
        ".card,.nz-x-card,.nz-tcard,.nz-stat-card,.nz-intro-card,.nz-live-stat,.nz-faq-item,.panel,.nz-owner-action,.nz-metric,.ob-card,.role-card,.choice,.nz-magic-spot"
      ) as HTMLElement | null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty("--mx", `${last.clientX - rect.left}px`);
      target.style.setProperty("--my", `${last.clientY - rect.top}px`);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);
  const inPreviewArea =
    pathname === "/student" || pathname.startsWith("/student/") ||
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const hideFooter =
    NO_FOOTER_PATHS.has(pathname) ||
    NO_FOOTER_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );

  return (
    <>
      <div id="main-content" data-route={pathname} tabIndex={-1} className="flex-1">{children}</div>
      {ownerPreview && inPreviewArea ? (
        <Link href="/owner" onClick={() => { try { window.localStorage.removeItem("nz_owner_preview"); } catch {} }} className="btn btn-primary fixed bottom-5 start-5 z-50 shadow-raised">
          <DemoIcon name="shield" size={16} />
          رجوع للوحة المالك
        </Link>
      ) : null}
      {hideFooter ? null : <Footer platformName={platformName} />}
    </>
  );
}
