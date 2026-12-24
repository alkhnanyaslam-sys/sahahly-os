"use client";

import { useRouter } from "next/navigation";
import DemoIcon from "@/components/student/DemoIcon";

/**
 * backBar('رجوع للرئيسية') الديمو حرفيًا: back-bar + back-link + أيقونة arrow.
 * السلوك إنتاجي: رجوع خطوة حقيقية جوه المنصة، أو للرئيسية لو رابط مباشر.
 */
export default function StudentBack({ fallback = "/student/today" }: { fallback?: string }) {
  const router = useRouter();

  function goBack() {
    let sameApp = false;
    try {
      sameApp = sessionStorage.getItem("student-nav") === "1";
    } catch { /* ignore */ }
    if (sameApp && window.history.length > 1) router.back();
    else router.push(fallback);
  }

  return (
    <button type="button" onClick={goBack} className="back-link">
      <DemoIcon name="arrow" /> رجوع للرئيسية
    </button>
  );
}
