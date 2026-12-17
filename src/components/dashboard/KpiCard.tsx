import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TINTS = {
  sky: "bg-sky-50 text-sky-700 ring-sky-100",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  amber: "bg-amber-50 text-amber-700 ring-amber-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
} as const;

const DOTS = {
  ok: "bg-emerald-500",
  wait: "bg-amber-500",
  quiet: "bg-line-strong",
} as const;

export type KpiTint = keyof typeof TINTS;
export type KpiState = keyof typeof DOTS;

/** بطاقة مؤشر: أيقونة في دائرة ملوّنة، الرقم كبير، وسطر واحد يقول معنى الرقم. */
export default function KpiCard({
  icon: Icon,
  label,
  value,
  caption,
  tint = "sky",
  state,
  stateLabel,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  caption?: string;
  tint?: KpiTint;
  state?: KpiState;
  stateLabel?: string;
}) {
  return (
    <article className="rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink-muted">{label}</p>
        <span className={cn("flex size-10 items-center justify-center rounded-full ring-1 ring-inset", TINTS[tint])}>
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold leading-none text-ink">{value}</p>
      {caption ? <p className="mt-2 text-xs leading-6 text-ink-muted">{caption}</p> : null}
      {state && stateLabel ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <span className={cn("size-2 rounded-full", DOTS[state])} aria-hidden="true" />
          {stateLabel}
        </p>
      ) : null}
    </article>
  );
}
