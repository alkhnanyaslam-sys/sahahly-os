/**
 * علامة NAZEMLY OS: أربع خلايا، واحدة منها إطار لسه فاضي — النظام وله مكان للجديد.
 * SVG بلون النص الحالي، فتشرب لون أي سياق من غير صورة نقطية.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2.6" width="8.4" height="8.4" rx="2.3" fill="currentColor" />
      <rect x="14" y="1.6" width="8.4" height="8.4" rx="2.3" stroke="currentColor" strokeWidth="1.8" />
      <rect x="2" y="13.8" width="8.4" height="8.4" rx="2.3" fill="currentColor" />
      <rect x="14" y="13.8" width="8.4" height="8.4" rx="2.3" fill="currentColor" />
    </svg>
  );
}
