"use client";

import { usePathname } from "next/navigation";
import Footer from "@/components/Footer";

/**
 * صفحات الطالب لها هويتها الخاصة: لا تذييل تسويقي ولا روابط موقع عام
 * تحت شاشة كويز أو مراجعة. باقي الصفحات تحتفظ بالتذييل.
 */
export default function ChromeGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStudentArea = pathname === "/student" || pathname.startsWith("/student/");

  return (
    <>
      <div className="flex-1">{children}</div>
      {isStudentArea ? null : <Footer />}
    </>
  );
}
