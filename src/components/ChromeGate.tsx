"use client";

import { usePathname } from "next/navigation";
import Footer from "@/components/Footer";

/**
 * صفحات الطالب لها هويتها الخاصة: لا تذييل تسويقي ولا روابط موقع عام
 * تحت شاشة كويز أو مراجعة. باقي الصفحات تحتفظ بالتذييل.
 */
export default function ChromeGate({
  children,
  platformName,
}: {
  children: React.ReactNode;
  platformName?: string;
}) {
  const pathname = usePathname();
  // الطالب والمدير والمدرس داخل النظام: مفيش تذييل تسويقي تحت شاشة شغل.
  const isAppArea =
    pathname === "/student" ||
    pathname.startsWith("/student/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/owner" ||
    pathname.startsWith("/owner/") ||
    pathname === "/trial-ended";

  return (
    <>
      <div className="flex-1">{children}</div>
      {isAppArea ? null : <Footer platformName={platformName} />}
    </>
  );
}
