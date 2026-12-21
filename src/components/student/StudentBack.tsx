"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";

/**
 * رجوع خطوة واحدة في مسار الطالب.
 *
 * لو الطالب جاي من صفحة جوّه المنصة، بنرجّعه للصفحة اللي قبلها.
 * ولو فتح الصفحة على طول (لينك من إشعار أو من واتساب) مفيش «خطوة ورا» أصلًا،
 * فبنرجّعه لصفحته الرئيسية بدل ما الزرار مايعملش حاجة أو يخرّجه من الموقع.
 */
export default function StudentBack({ fallback = "/student" }: { fallback?: string }) {
  const router = useRouter();

  function goBack() {
    const cameFromInside =
      typeof document !== "undefined" &&
      document.referrer !== "" &&
      document.referrer.startsWith(window.location.origin);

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
      رجوع
    </button>
  );
}
