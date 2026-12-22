"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";

/**
 * رجوع خطوة واحدة لورا.
 *
 * قبل كده الزرار ده كان بيرجّع دايمًا لكروت الأقسام على الرئيسية — يعني من
 * جوّه امتحان أو من صفحة نتيجة، «رجوع» بيرمي الطالب بره القسم كله. دلوقتي:
 * لو الطالب وصل من صفحة تانية جوه المنصة، الزرار بيرجّع خطوة واحدة بالتاريخ
 * (ونفس اللي بيعمله زرار المتصفح)، ولو فتح الرابط على طول أو جاي من بره،
 * بيروح للمستوى الأعلى اللي بيتحدد في `fallback`.
 */
export default function StudentBack({
  fallback = "/student",
  label = "رجوع",
}: {
  fallback?: string;
  label?: string;
}) {
  const router = useRouter();

  function goBack() {
    let cameFromInside = false;
    try {
      const referrer = document.referrer;
      if (referrer) {
        const url = new URL(referrer);
        cameFromInside =
          url.origin === window.location.origin && url.pathname.startsWith("/student");
      }
    } catch {
      cameFromInside = false;
    }
    if (cameFromInside && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(fallback);
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="tap shrink-0 gap-1 rounded-pill border border-line bg-surface px-3 py-2 text-sm font-bold text-ink-soft"
      aria-label="رجوع خطوة لورا"
    >
      <ChevronRight size={16} aria-hidden="true" />
      {label}
    </button>
  );
}
