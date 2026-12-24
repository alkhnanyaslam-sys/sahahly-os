/**
 * علامة نظملي كما في الديمو المعتمد: حرف N متدرج أزرق #2563eb إلى
 * أخضر مزرق #0aa88f، ونقطة كهرمانية #f2a93b.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="nazemly-n" x1="4" y1="20" x2="20" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#0aa88f" />
        </linearGradient>
      </defs>
      <path
        d="M5 20 V4 L19 20 V4"
        stroke="url(#nazemly-n)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19" cy="4" r="2.1" fill="#f2a93b" />
    </svg>
  );
}
