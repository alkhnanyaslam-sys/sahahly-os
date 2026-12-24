import type { LucideIcon } from "lucide-react";
import { IconTile, StatusPill, type TeacherTone } from "@/components/dashboard/TeacherUI";

export type KpiState = "ok" | "wait" | "quiet";

/**
 * بطاقة مؤشر الديمو: بلاطة أيقونة ملوّنة (أزرق/أخضر مزرق/بنفسجي/كهرماني)،
 * الرقم هو البطل بخط عريض وأرقام جدولية، وحبة حالة تحت خط فاصل.
 */
export default function KpiCard({
  icon,
  label,
  value,
  caption,
  state,
  stateLabel,
  tone = "blue",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  caption?: string;
  state?: KpiState;
  stateLabel?: string;
  tone?: TeacherTone;
}) {
  return (
    <article className="card card-hover p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="pt-1 text-[0.8125rem] font-bold leading-5 text-ink-muted">{label}</p>
        <IconTile icon={icon} tone={tone} />
      </div>
      <p className="mt-2 text-[1.75rem] font-extrabold leading-none tracking-tight tabular-nums text-ink">{value}</p>
      {caption ? <p className="mt-2 text-caption leading-6 text-ink-muted">{caption}</p> : null}
      {state && stateLabel ? (
        <div className="mt-3 border-t border-line pt-3">
          <StatusPill tone={state === "ok" ? "success" : state === "wait" ? "amber" : "quiet"}>{stateLabel}</StatusPill>
        </div>
      ) : null}
    </article>
  );
}
