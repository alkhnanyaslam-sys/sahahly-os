import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const DOTS = {
  ok: "bg-emerald-500",
  wait: "bg-amber-500",
  quiet: "bg-line-strong",
} as const;

export type KpiState = keyof typeof DOTS;

/**
 * بطاقة مؤشر: الرقم هو البطل، والأيقونة هادية في المربّع.
 * اللون هنا للحالة بس (محتاج قرار / تمام)، مش زينة لكل كارت.
 */
export default function KpiCard({
  icon: Icon,
  label,
  value,
  caption,
  state,
  stateLabel,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  caption?: string;
  state?: KpiState;
  stateLabel?: string;
}) {
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="stat-label">{label}</p>
        <span className="flex size-9 items-center justify-center rounded-control border border-line text-ink-muted">
          <Icon size={17} aria-hidden="true" />
        </span>
      </div>
      <p className="stat-value mt-3 text-2xl sm:text-3xl">{value}</p>
      {caption ? <p className="mt-2 text-caption leading-6 text-ink-muted">{caption}</p> : null}
      {state && stateLabel ? (
        <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-3 text-xs font-semibold text-ink-soft">
          <span className={cn("size-1.5 rounded-full", DOTS[state])} aria-hidden="true" />
          {stateLabel}
        </p>
      ) : null}
    </article>
  );
}
