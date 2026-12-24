import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";

/**
 * قطع واجهة الطالب منقولة حرفيًا من ديمو v10:
 * page-head / sec-title / card-head / empty / metric / h-ic.
 * البيانات الحقيقية بتيجي من الصفحات زي ما هي؛ الشكل بس هو المنقول.
 */

export type Tone = "blue" | "teal" | "violet" | "navy";

export const TONE_STYLE: Record<Tone, CSSProperties> = {
  blue: { backgroundColor: "var(--d-blue-soft)", color: "var(--d-blue)" },
  teal: { backgroundColor: "var(--d-teal-soft)", color: "var(--d-teal-d)" },
  violet: { backgroundColor: "var(--d-violet-soft)", color: "var(--d-violet-d)" },
  navy: { backgroundColor: "var(--d-navy)", color: "#fff" },
};

export const TONE_SOLID: Record<Tone, CSSProperties> = {
  blue: { backgroundColor: "var(--d-blue)", color: "#fff" },
  teal: { backgroundColor: "var(--d-teal)", color: "#fff" },
  violet: { backgroundColor: "var(--d-violet)", color: "#fff" },
  navy: { backgroundColor: "var(--d-navy)", color: "#fff" },
};

/** h-ic الديمو: 42px، radius 12px. */
export function ToneTile({
  icon: Icon,
  demoIcon,
  tone = "blue",
  size = "md",
  className,
}: {
  icon?: LucideIcon;
  demoIcon?: DemoIconName;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const px = size === "lg" ? 42 : size === "sm" ? 36 : 42;
  return (
    <span
      aria-hidden="true"
      style={{ ...TONE_STYLE[tone], width: px, height: px, borderRadius: 12 }}
      className={cn("h-ic grid shrink-0 place-items-center", className)}
    >
      {demoIcon ? <DemoIcon name={demoIcon} /> : Icon ? <Icon size={22} strokeWidth={1.8} /> : null}
    </span>
  );
}

/**
 * غلاف الصفحة: الديمو بيحط المحتوى مباشرة جوه .main بحشوها الحرفي،
 * فمفيش max-width ولا padding إضافي هنا. width=focus بيضيّق العمود
 * لصفحات الحساب بس (ملفي/الإعدادات) زي ما كانت.
 */
export function PageShell({
  children,
  width = "wide",
  className,
}: {
  children: ReactNode;
  width?: "wide" | "focus";
  className?: string;
}) {
  if (width === "focus") {
    return (
      <div className={cn("mx-auto w-full max-w-3xl", className)}>{children}</div>
    );
  }
  return <div className={className}>{children}</div>;
}

/** head() الديمو حرفيًا: page-head فيها h1 بالعنوان والأيقونة و p بالوصف. */
export function PageHeader({
  demoIcon,
  title,
  description,
  actions,
  className,
}: {
  icon?: LucideIcon;
  demoIcon?: DemoIconName;
  tone?: Tone;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("page-head", className)}>
      <div>
        <h1>
          {title} {demoIcon ? <DemoIcon name={demoIcon} /> : null}
        </h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="sp">{actions}</div> : null}
    </div>
  );
}

/** sec-title الديمو حرفيًا. */
export function SectionTitle({
  title,
  hint,
  action,
  className,
}: {
  icon?: LucideIcon;
  demoIcon?: DemoIconName;
  tone?: Tone;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("sec-title", className)}>
      <div>
        <h2>{title}</h2>
        {hint ? <p className="small muted">{hint}</p> : null}
      </div>
      {action ? <span style={{ marginInlineStart: "auto" }}>{action}</span> : null}
    </div>
  );
}

/** empty الديمو حرفيًا جوه بطاقة. */
export function EmptyState({
  icon: Icon,
  demoIcon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  demoIcon?: DemoIconName;
  tone?: Tone;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("card", className)}>
      <div className="empty">
        <span className="eic" aria-hidden="true">
          {demoIcon ? <DemoIcon name={demoIcon} /> : Icon ? <Icon size={42} strokeWidth={1.8} /> : null}
        </span>
        <b style={{ color: "var(--d-ink)" }}>{title}</b>
        {description ? <p className="small" style={{ marginTop: ".35rem" }}>{description}</p> : null}
        {action ? <div style={{ marginTop: "1rem" }}>{action}</div> : null}
      </div>
    </section>
  );
}

/** metric الديمو حرفيًا: k + v + d. */
export function StatCard({
  demoIcon,
  label,
  value,
  hint,
}: {
  icon?: LucideIcon;
  demoIcon?: DemoIconName;
  tone?: Tone;
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="metric">
      <span className="k">
        {demoIcon ? <DemoIcon name={demoIcon} /> : null} {label}
      </span>
      <div className="v num">{value}</div>
      {hint ? <span className="d muted">{hint}</span> : null}
    </div>
  );
}
