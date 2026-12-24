"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";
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
  // زر رجوع المالك عند المعاينة كطالب/مدرس: العلم بيتحط من قائمة حساب المالك،
  // والرجوع الفعلي للوحة محمي بجلستها على الخادم — العلم للعرض بس.
  const [ownerPreview, setOwnerPreview] = useState(false);
  useEffect(() => {
    try {
      setOwnerPreview(window.localStorage.getItem("nz_owner_preview") === "1");
    } catch {
      setOwnerPreview(false);
    }
  }, [pathname]);
  // الطالب والمدير والمدرس داخل النظام: مفيش تذييل تسويقي تحت شاشة شغل.
  const isAppArea =
    pathname === "/student" ||
    pathname.startsWith("/student/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/owner" ||
    pathname.startsWith("/owner/") ||
    pathname === "/trial-ended";

  const inPreviewArea =
    pathname === "/student" ||
    pathname.startsWith("/student/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/");

  return (
    <>
      <div className="flex-1">{children}</div>
      {ownerPreview && inPreviewArea ? (
        <Link
          href="/owner"
          onClick={() => {
            try {
              window.localStorage.removeItem("nz_owner_preview");
            } catch {}
          }}
          className="btn btn-primary fixed bottom-5 start-5 z-50 shadow-raised"
        >
          <ShieldCheck size={16} aria-hidden="true" />
          رجوع للوحة المالك
        </Link>
      ) : null}
      {isAppArea ? null : <Footer platformName={platformName} />}
    </>
  );
}
