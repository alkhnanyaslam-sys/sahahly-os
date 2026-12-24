import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * نظام الشكل الموحد لقسم الطالب (هوية الديمو المعتمد):
 * أبيض دافئ، أزرق كهربائي/ملكي، أخضر مزرق، بنفسجي ناعم، كحلي.
 * كل صفحة طالب بتتبني من القطع دي: غلاف واحد، رأس صفحة واحد،
 * بطاقات كثيفة واحدة، حالات فارغة واحدة — مفيش صفحة بشكل لوحدها.
 * الألوان من متغيرات globals.css بس، فالوضع الليلي بيشتغل لوحده.
 */

export type Tone = "blue" | "teal" | "violet" | "navy";

export const TONE_STYLE: Record<Tone, CSSProperties> = {
  blue: { backgroundColor: "var(--primary-soft)", color: "var(--primary-hover)" },
  teal: { backgroundColor: "var(--secondary-soft)", color: "var(--secondary)" },
  violet: { backgroundColor: "var(--violet-soft)", color: "var(--violet)" },
  navy: { backgroundColor: "var(--navy)", color: "#fff" },
};

export const TONE_SOLID: Record<Tone, CSSProperties> = {
  blue: { backgroundColor: "var(--primary)", color: "#fff" },
  teal: { backgroundColor: "#0aa88f", color: "#fff" },
  violet: { backgroundColor: "var(--violet)", color: "#fff" },
  navy: { backgroundColor: "var(--navy)", color: "#fff" },
};

/** أيقونة خطية جوه مربع ملوّن ناعم — علامة كل قسم وبطاقة. */
export function ToneTile({
  icon: Icon,
  tone = "blue",
  size = "md",
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const box = size === "lg" ? "size-12 rounded-card" : size === "sm" ? "size-9 rounded-control" : "size-11 rounded-control";
  const glyph = size === "lg" ? 24 : size === "sm" ? 17 : 20;
  return (
    <span
      aria-hidden="true"
      style={TONE_STYLE[tone]}
      className={cn("flex shrink-0 items-center justify-center", box, className)}
    >
      <Icon size={glyph} strokeWidth={2.1} />
    </span>
  );
}

/** غلاف الصفحة الموحد: عرض واحد ومسافات واحدة، ومساحة لشريط الموبايل. */
export function PageShell({
  children,
  width = "wide",
  className,
}: {
  children: ReactNode;
  width?: "wide" | "focus";
  className?: string;
}) {
  return (
    <main
      className={cn(
        "mx-auto w-full px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7",
        width === "wide" ? "max-w-6xl" : "max-w-3xl",
        className
      )}
    >
      {children}
    </main>
  );
}

/** رأس الصفحة الموحد: أيقونة القسم + عنوان + وصف + أفعال اختيارية. */
export function PageHeader({
  icon,
  tone = "blue",
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-3.5">
        <ToneTile icon={icon} tone={tone} size="lg" />
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-caption font-bold" style={{ color: "var(--primary-hover)" }}>
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
          {description ? (
            <p className="mt-1 max-w-2xl text-sm leading-7 text-ink-soft">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** عنوان قسم داخل الصفحة مع أيقونة وعدّاد اختياري. */
export function SectionTitle({
  icon: Icon,
  tone = "blue",
  title,
  hint,
  action,
  className,
}: {
  icon?: LucideIcon;
  tone?: Tone;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", className)}>
      <div className="flex items-center gap-2.5">
        {Icon ? <ToneTile icon={Icon} tone={tone} size="sm" /> : null}
        <div>
          <h2 className="text-base font-extrabold leading-6 text-ink">{title}</h2>
          {hint ? <p className="text-caption leading-5 text-ink-muted">{hint}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

/** حالة فارغة صادقة موحدة: أيقونة + جملة + فعل اختياري. */
export function EmptyState({
  icon: Icon,
  tone = "blue",
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("state-empty", className)}>
      <ToneTile icon={Icon} tone={tone} size="lg" />
      <p className="text-sm font-extrabold text-ink">{title}</p>
      {description ? <p className="max-w-md text-sm leading-7">{description}</p> : null}
      {action}
    </div>
  );
}

/** بطاقة رقم حقيقي: أيقونة + قيمة + اسم — بلا أرقام وهمية. */
export function StatCard({
  icon,
  tone = "blue",
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  tone?: Tone;
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="card-dense flex items-center gap-3 px-4 py-3.5">
      <ToneTile icon={icon} tone={tone} />
      <div className="min-w-0">
        <p className="stat-label">{label}</p>
        <p className="text-2xl font-extrabold leading-8 text-ink" style={{ fontVariantNumeric: "tabular-nums" }}>
          {value}
        </p>
        {hint ? <p className="text-caption leading-5 text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}
