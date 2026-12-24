"use client";

import { usePathname } from "next/navigation";
import Footer from "@/components/Footer";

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
  const hideFooter =
    NO_FOOTER_PATHS.has(pathname) ||
    NO_FOOTER_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );

  return (
    <>
      <div className="flex-1">{children}</div>
      {hideFooter ? null : <Footer platformName={platformName} />}
    </>
  );
}
