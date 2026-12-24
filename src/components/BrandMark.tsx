"use client";

import { useId } from "react";

/**
 * علامة نظملي (الديمو المعتمد): حرف N متدرج من الأزرق #2563eb إلى
 * الأخضر المزرق #0aa88f، ونقطة كهرمانية #f2a93b عند قمته.
 * SVG أصلي بلا صورة، ويعمل على الفاتح والكحلي والليلي.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gradientId} x1="4" y1="20" x2="20" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#0aa88f" />
        </linearGradient>
      </defs>
      <path
        d="M5 19.5v-15l14 15v-15"
        stroke={`url(#${gradientId})`}
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19" cy="4.5" r="2.1" fill="#f2a93b" />
    </svg>
  );
}
