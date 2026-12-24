import Link from "next/link";
import { ArrowLeft, Wallet } from "lucide-react";
import { formatEGP, formatPercentAr, toArabicDigits } from "@/lib/utils";
import { SectionCard } from "@/components/dashboard/TeacherUI";

/**
 * حلقة السداد: نسبة الطلاب اللي سدّدوا الشهر بالكامل من النشطين.
 * النسبة والأعداد محسوبة من السجلات نفسها، لا من جدول رسوم لا نملكه.
 * الألوان: أزرق كهربائي للمكتمل، كهرماني للجزئي، رمادي لغير المدفوع.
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

  const legend = [
    { label: "سدّدوا بالكامل", count: paidCount, dot: "bg-[var(--primary)]" },
    { label: "سداد جزئي", count: partialCount, dot: "bg-[var(--warning)]" },
    { label: "لسه ما دفعوا", count: unpaidCount, dot: "bg-line-strong" },
  ];

  return (
    <SectionCard
      title="تحصيل الشهر"
      subtitle="حالة سداد اشتراكات الطلاب النشطين"
      icon={Wallet}
      tone="violet"
      action={
        <Link href="/dashboard/payments" className="link-quiet min-h-11">
          المدفوعات
          <ArrowLeft size={15} aria-hidden="true" />
        </Link>
      }
      bodyClassName="p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-5">
        <svg viewBox="0 0 128 128" className="h-28 w-28 shrink-0" role="img" aria-label={`سداد ${percent}٪`}>
          <circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" className="text-line" strokeWidth="11" />
          <circle
            cx="64"
            cy="64"
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
            transform="rotate(-90 64 64)"
          />
          <text x="64" y="62" textAnchor="middle" className="fill-ink" style={{ fontSize: 21, fontWeight: 800 }}>
            {formatPercentAr(percent)}
          </text>
          <text x="64" y="82" textAnchor="middle" className="fill-current text-ink-muted" style={{ fontSize: 10.5 }}>
            سدّدوا بالكامل
          </text>
        </svg>

        <div className="min-w-44 flex-1">
          <p className="text-[1.625rem] font-extrabold leading-none tracking-tight tabular-nums text-ink">
            {formatEGP(collected)}
          </p>
          <p className="mt-1.5 text-caption text-ink-muted">المحصّل فعليًا هذا الشهر</p>
          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            {legend.map((row) => (
              <li key={row.label} className="flex items-center gap-2 text-[0.8125rem] text-ink-soft">
                <span className={`size-2 rounded-full ${row.dot}`} aria-hidden="true" />
                <span className="flex-1">{row.label}</span>
                <span className="font-extrabold tabular-nums text-ink">{toArabicDigits(row.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SectionCard>
  );
}
