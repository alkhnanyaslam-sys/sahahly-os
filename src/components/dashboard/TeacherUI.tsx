import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import DemoIcon, { type DemoIconName } from "@/components/dashboard/DemoIcon";

/** أيقونة قسم المدرس: اسم أيقونة الديمو أو مكوّن Lucide قديم. */
export type TeacherIcon = DemoIconName | LucideIcon;
import { cn } from "@/lib/utils";

/**
 * بدائيات قسم المدرس الموحّدة (الديمو المعتمد: Duolingo × Stripe).
 * كل صفحة مدرس تبني من هنا: بطاقة قسم بهيدر، بلاطة أيقونة ملوّنة،
 * حبة حالة، حالة فارغة، وشريط تقدّم — بدل ما كل صفحة تخترع شكلها.
 * الألوان من متغيّرات globals.css فقط (تشتغل في الليلي تلقائيًا).
 */

export type TeacherTone = "blue" | "teal" | "violet" | "amber" | "navy" | "danger";

const TILE: Record<TeacherTone, string> = {
  blue: "bg-[var(--primary-soft)] text-[var(--primary-hover)]",
  teal: "bg-[var(--secondary-soft)] text-[var(--secondary)]",
  violet: "bg-[var(--violet-soft)] text-[var(--violet)]",
  amber: "bg-[var(--warning-soft)] text-[var(--warning)]",
  navy: "bg-[var(--navy)] text-white",
  danger: "bg-[var(--error-soft)] text-[var(--error)]",
};

export function IconTile({
  icon,
  tone = "blue",
  size = "md",
  className,
}: {
  icon: TeacherIcon;
  tone?: TeacherTone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const box = size === "sm" ? "size-8 rounded-[0.625rem]" : size === "lg" ? "size-12 rounded-card" : "size-10 rounded-control";
  const glyph = size === "sm" ? 15 : size === "lg" ? 22 : 18;
  return (
    <span className={cn("flex shrink-0 items-center justify-center", box, TILE[tone], className)} aria-hidden="true">
      {typeof icon === "string" ? <DemoIcon name={icon} size={glyph} /> : (() => { const Icon = icon; return <Icon size={glyph} strokeWidth={2.2} />; })()}
    </span>
  );
}

const PILL: Record<TeacherTone | "success" | "quiet", string> = {
  blue: "bg-[var(--primary-soft)] text-[var(--primary-hover)]",
  teal: "bg-[var(--secondary-soft)] text-[var(--secondary)]",
  violet: "bg-[var(--violet-soft)] text-[var(--violet)]",
  amber: "bg-[var(--warning-soft)] text-[var(--warning)]",
  navy: "bg-[var(--navy)] text-white",
  danger: "bg-[var(--error-soft)] text-[var(--error)]",
  success: "bg-[var(--success-soft)] text-[var(--success)]",
  quiet: "bg-surface-muted text-ink-muted",
};

export function StatusPill({
  tone = "quiet",
  dot = true,
  children,
  className,
}: {
  tone?: TeacherTone | "success" | "quiet";
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-bold", PILL[tone], className)}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** بطاقة قسم بهيدر Stripe: عنوان + سطر شرح + إجراء، ومحتوى تحت خط فاصل. */
export function SectionCard({
  title,
  subtitle,
  icon,
  tone = "blue",
  action,
  children,
  className,
  bodyClassName,
  ariaLabel,
}: {
  title: string;
  subtitle?: string;
  icon?: TeacherIcon;
  tone?: TeacherTone;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  ariaLabel?: string;
}) {
  return (
    <section aria-label={ariaLabel ?? title} className={cn("card overflow-hidden", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          {icon ? <IconTile icon={icon} tone={tone} size="sm" /> : null}
          <div className="min-w-0">
            <h2 className="truncate text-[0.9375rem] font-extrabold leading-6 text-ink">{title}</h2>
            {subtitle ? <p className="text-xs leading-5 text-ink-muted">{subtitle}</p> : null}
          </div>
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** حالة فارغة موحّدة: بلاطة أيقونة + جملة + إجراء اختياري. */
export function EmptyState({
  icon,
  tone = "blue",
  title,
  body,
  action,
  className,
}: {
  icon: TeacherIcon;
  tone?: TeacherTone;
  title: string;
  body?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-6 py-10 text-center", className)}>
      <IconTile icon={icon} tone={tone} size="lg" />
      <p className="mt-1 text-sm font-extrabold text-ink">{title}</p>
      {body ? <p className="max-w-md text-sm leading-7 text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** شريط تقدّم رفيع بلون الهوية (نسبة حقيقية من البيانات، تُقصّ 0–100). */
export function ProgressBar({
  value,
  tone = "blue",
  label,
  className,
}: {
  value: number;
  tone?: TeacherTone;
  label: string;
  className?: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  const fill =
    tone === "teal"
      ? "bg-[var(--secondary)]"
      : tone === "violet"
        ? "bg-[var(--violet)]"
        : tone === "amber"
          ? "bg-[var(--warning)]"
          : tone === "danger"
            ? "bg-[var(--error)]"
            : "bg-[var(--primary)]";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-2 w-full overflow-hidden rounded-pill bg-surface-muted", className)}
    >
      <div className={cn("h-full rounded-pill transition-[width] duration-300", fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** صف أفاتار بحروف الاسم الأولى — بديل صورة، بلا صور خارجية. */
export function AvatarInitials({ name, tone = "blue", className }: { name: string; tone?: TeacherTone; className?: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "؟";
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold", TILE[tone], className)}
    >
      {initials}
    </span>
  );
}
