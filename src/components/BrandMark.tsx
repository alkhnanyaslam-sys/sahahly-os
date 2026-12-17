/**
 * علامة NAZEMLY OS: خط واحد بيتطبق على نفسه لحد ما يستقر — الشغل المبعتر
 * لما يدخل النظام. SVG بلون النص الحالي، فتاخد لون أي سياق.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M19.2 4.6 H5.4 V19.4 H18.4 V9.4 H10.4 V14.6"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
