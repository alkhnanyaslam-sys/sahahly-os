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
      <div id="main-content" tabIndex={-1} className="flex-1">{children}</div>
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
