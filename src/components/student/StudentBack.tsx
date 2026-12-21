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
    // الرجوع بيرجّع لكروت الأقسام على الرئيسية، مش لقسم تاني:
    // الأقسام منفصلة عن بعضها، فمفيش تنقّل من قسم لقسم.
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
