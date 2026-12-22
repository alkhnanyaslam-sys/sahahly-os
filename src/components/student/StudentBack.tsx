"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";

/**
 * رجوع من القسم لكروت الأقسام على الرئيسية.
 *
 * كل قسم لوحده، فمفيش رجوع لقسم تاني ولا history.back ممكن يودّي مكان غلط:
 * الزرار بيرجّع دايمًا لصفحة الطالب الرئيسية (كروت الأقسام).
 */
export default function StudentBack({ fallback = "/student" }: { fallback?: string }) {
  const router = useRouter();

  function goBack() {
    // رجوع للمستوى السابق فعلًا: من صفحة فرعية لصفحتها الأم، ومن قسم
    // للرئيسية. لو مفيش تاريخ داخل المنصة (رابط مباشر) بنرجع للرئيسية
    // بدل ما نطلع بره المنصة أو ندخل في حلقة.
    let sameApp = false;
    try {
      sameApp = sessionStorage.getItem("student-nav") === "1";
    } catch { /* ignore */ }
    if (sameApp && window.history.length > 1) router.back();
    else router.push(fallback);
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="btn-secondary shrink-0 px-3 text-sm"
      aria-label="رجوع خطوة لورا"
    >
      <ChevronRight size={16} aria-hidden="true" />
      رجوع
    </button>
  );
}
