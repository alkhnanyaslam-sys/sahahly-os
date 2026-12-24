"use client";

import { useId } from "react";

/**
 * علامة نظملي المعتمدة: حرف N بتدرج أزرق-أخضر مزرق ونقطة كهرمانية
 * عند الطرف العلوي — نفس شعار الديمو في الهيدر والتحميل والدخول.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gradientId} x1="4" y1="20" x2="20" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#0aa88f" />
        </linearGradient>
      </defs>
      <path
        d="M5.5 19.5 V5 L18.5 19.5 V6.8"
        stroke={`url(#${gradientId})`}
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18.5" cy="4.4" r="2.1" fill="#f2a93b" />
    </svg>
  );
}
