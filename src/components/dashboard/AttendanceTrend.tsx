import { toArabicDigits } from "@/lib/utils";

export interface TrendPoint {
  label: string;
  present: number;
  total: number;
}

/**
 * شكل الحضور في آخر ٧ أيام كخط صغير مرسوم بـ SVG.
 * لو مفيش بيانات كفاية، الصفحة تقول كده بدل ما ترسم خطًا فاضيًا.
 */
export default function AttendanceTrend({ points }: { points: TrendPoint[] }) {
  const daysWithData = points.filter((p) => p.total > 0);
  if (daysWithData.length < 2) {
    return (
      <section className="rounded-card border border-line bg-white p-5 shadow-card">
        <h2 className="text-sm font-semibold text-ink-muted">حضور آخر ٧ أيام</h2>
        <p className="mt-3 text-sm leading-7 text-ink-soft">
          لسه مفيش حضور مسجّل كفاية لرسم شكل. أول ما تسجّل حضور يومين، الخط يظهر هنا.
        </p>
      </section>
    );
  }

  const w = 260;
  const h = 64;
  const max = Math.max(...points.map((p) => (p.total > 0 ? p.present / p.total : 0)), 0.1);
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const coords = points.map((p, i) => {
    const value = p.total > 0 ? p.present / p.total : 0;
    return [i * step, h - (value / max) * (h - 8) - 4] as const;
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;

  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-ink-muted">حضور آخر ٧ أيام</h2>
        <p className="text-xs text-ink-muted">
          {toArabicDigits(daysWithData.length)} يوم فيه تسجيل
        </p>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-16 w-full" role="img" aria-label="شكل الحضور في آخر سبعة أيام">
        <path d={area} className="fill-emerald-50" />
        <path d={line} fill="none" className="stroke-emerald-600" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className="mt-2 flex justify-between text-[10px] text-ink-muted">
        {points.map((p) => (
          <span key={p.label}>{p.label}</span>
        ))}
      </div>
    </section>
  );
}
