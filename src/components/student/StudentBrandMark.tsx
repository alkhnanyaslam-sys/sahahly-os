/** شعار نظملي في نطاق الطالب: حرف N بتدرج أزرق-أخضر مزرق ونقطة كهرمانية. */
export default function StudentBrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="nazemly-n" x1="6" y1="34" x2="34" y2="6" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563eb" />
          <stop offset="1" stopColor="#0aa88f" />
        </linearGradient>
      </defs>
      <path d="M10 32V8l20 24V8" stroke="url(#nazemly-n)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="33" cy="7" r="3.4" fill="#f2a93b" />
    </svg>
  );
}
