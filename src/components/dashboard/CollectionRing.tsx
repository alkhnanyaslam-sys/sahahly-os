import { formatEGP, formatPercentAr, toArabicDigits } from "@/lib/utils";

/**
 * حلقة السداد: نسبة الطلاب اللي سدّدوا الشهر بالكامل من إجمالي سجلات الشهر.
 * النسبة محسوبة من السجلات نفسها، لا من جدول رسوم لا نملكه.
 */
export default function CollectionRing({
  paidCount,
  totalCount,
  collected,
  partialCount,
  unpaidCount,
}: {
  paidCount: number;
  totalCount: number;
  collected: number;
  partialCount: number;
  unpaidCount: number;
}) {
  const ratio = totalCount > 0 ? paidCount / totalCount : 0;
  const percent = Math.round(ratio * 100);
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const dash = circumference * ratio;

  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-card" aria-label="تحصيل الشهر">
      <h2 className="text-sm font-semibold text-ink-muted">تحصيل الشهر</h2>
      <div className="mt-4 flex items-center gap-5">
        <svg viewBox="0 0 128 128" className="h-32 w-32 shrink-0" role="img" aria-label={`سداد ${percent}٪`}>
          <circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" className="text-sky-100" strokeWidth="12" />
          <circle
            cx="64"
            cy="64"
            r={r}
            fill="none"
            stroke="currentColor"
            className="text-emerald-600"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
            transform="rotate(-90 64 64)"
          />
          <text x="64" y="62" textAnchor="middle" className="fill-ink text-[22px] font-bold" style={{ fontSize: 22 }}>
            {formatPercentAr(percent)}
          </text>
          <text x="64" y="82" textAnchor="middle" className="fill-current text-[11px]" style={{ fontSize: 11 }}>
            سدّدوا بالكامل
          </text>
        </svg>

        <div className="min-w-0">
          <p className="text-2xl font-bold text-ink">{formatEGP(collected)}</p>
          <p className="mt-1 text-xs leading-6 text-ink-muted">
            محصّل هذا الشهر من {toArabicDigits(paidCount)} {paidCount <= 10 ? "طلاب" : "طالبًا"} سدّدوا بالكامل
            {partialCount > 0 ? `، و${toArabicDigits(partialCount)} سداد جزئي` : ""}
            {unpaidCount > 0 ? `، و${toArabicDigits(unpaidCount)} لسه ما دفعوا حاجة` : ""}.
          </p>
        </div>
      </div>
    </section>
  );
}
