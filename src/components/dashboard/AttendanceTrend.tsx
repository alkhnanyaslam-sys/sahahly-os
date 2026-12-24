import Link from "next/link";
import { ArrowLeft, CalendarCheck2 } from "lucide-react";
import { formatPercentAr, toArabicDigits } from "@/lib/utils";
import { EmptyState, SectionCard } from "@/components/dashboard/TeacherUI";

export interface TrendPoint {
  label: string;
  present: number;
  total: number;
}

/**
 * حضور آخر 7 أيام كأعمدة Stripe دقيقة: عمود لكل يوم بنسبة الحاضرين،
 * واليوم الحالي مميّز بالأزرق الكهربائي وباقي الأيام بالأخضر المزرق.
 * لو مفيش بيانات كفاية، البطاقة تقول كده بدل ما ترسم أعمدة فاضية.
 */
export default function AttendanceTrend({ points }: { points: TrendPoint[] }) {
  const daysWithData = points.filter((p) => p.total > 0);
  const today = points[points.length - 1];

  return (
    <SectionCard
      title="حضور آخر 7 أيام"
      subtitle={
        today && today.total > 0
          ? `النهاردة حضر ${toArabicDigits(today.present)} من ${toArabicDigits(today.total)} مسجّلين`
          : "نسبة الحاضرين من المسجّلين كل يوم"
      }
      icon={CalendarCheck2}
      tone="teal"
      action={
        <Link href="/dashboard/attendance" className="link-quiet min-h-11">
          الحضور
          <ArrowLeft size={15} aria-hidden="true" />
        </Link>
      }
    >
      {daysWithData.length < 2 ? (
        <EmptyState
          icon={CalendarCheck2}
          tone="teal"
          title="لسه مفيش حضور مسجّل كفاية"
          body="أول ما تسجّل حضور يومين، أعمدة الحضور تظهر هنا."
        />
      ) : (
        <div className="p-4 sm:p-5">
          <div
            className="flex h-32 items-end gap-2 sm:gap-3"
            role="img"
            aria-label={`حضور آخر سبعة أيام، ${toArabicDigits(daysWithData.length)} يوم فيه تسجيل`}
          >
            {points.map((point, index) => {
              const pct = point.total > 0 ? Math.round((point.present / point.total) * 100) : 0;
              const isToday = index === points.length - 1;
              return (
                <div key={`${point.label}-${index}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[0.6875rem] font-bold tabular-nums text-ink-muted">
                    {point.total > 0 ? formatPercentAr(pct) : "—"}
                  </span>
                  <div className="flex w-full max-w-9 flex-1 items-end overflow-hidden rounded-t-[0.375rem] bg-surface-muted">
                    <div
                      className={`w-full rounded-t-[0.375rem] ${isToday ? "bg-[var(--primary)]" : "bg-[var(--secondary)]"}`}
                      style={{ height: `${point.total > 0 ? Math.max(pct, 6) : 0}%` }}
                    />
                  </div>
                  <span className={`text-[0.6875rem] ${isToday ? "font-extrabold text-ink" : "text-ink-muted"}`}>
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
