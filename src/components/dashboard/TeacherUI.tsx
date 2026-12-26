import type { CSSProperties, ReactNode } from "react";
import DemoIcon, { type DemoIconName } from "@/components/dashboard/DemoIcon";
import { cn } from "@/lib/utils";

/**
 * بدائيات المدرس بلغة الديمو المعتمد فقط (nz-tcard / nz-card-head /
 * nz-pill2 / nz-empty / nz-bar) — لا Lucide ولا بطاقات الشكل القديم.
 * الأيقونة اسم أيقونة ديمو حصرًا. القيم الاحتياطية بعد var() عشان
 * المكوّنات المشتركة (فوترة/نمو) بره نطاق .nz-teacher ما تتكسرش،
 * و light-dark() بنفس قيم الليلي في globals بيحفظ تباين PR #87.
 */
export type TeacherIcon = DemoIconName;
export type TeacherTone = "blue" | "teal" | "violet" | "amber" | "navy" | "danger";

const TILE: Record<TeacherTone, CSSProperties> = {
  blue: { background: "light-dark(#e8f0fe,#16294f)", color: "light-dark(#0d43b8,#9dc2ff)" },
  teal: { background: "light-dark(#e3f6f1,#0d2f2a)", color: "light-dark(#06705e,#5eead4)" },
  violet: { background: "light-dark(#efedfd,#241d4d)", color: "light-dark(#5f3fe0,#c4b5fd)" },
  amber: { background: "light-dark(#fdf3e0,#3a2c10)", color: "light-dark(#92600d,#f2c169)" },
  navy: { background: "#0c1a36", color: "#fff" },
  danger: { background: "light-dark(#fdeef1,#3a1622)", color: "light-dark(#b02a45,#ff9db2)" },
};

export const TONE_SOLID: Record<TeacherTone, string> = {
  blue: "#1457e6",
  teal: "#0bb39a",
  violet: "#7b5cff",
  amber: "#f59e0b",
  navy: "#0c1a36",
  danger: "#ef5d7a",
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
  const box = size === "sm" ? "size-8 rounded-[0.625rem]" : size === "lg" ? "size-12 rounded-[14px]" : "size-10 rounded-[12px]";
  const glyph = size === "sm" ? 16 : size === "lg" ? 24 : 20;
  return (
    <span className={cn("flex shrink-0 items-center justify-center", box, className)} style={TILE[tone]} aria-hidden="true">
      <DemoIcon name={icon} size={glyph} />
    </span>
  );
}

const PILL: Record<TeacherTone | "success" | "quiet", CSSProperties> = {
  blue: { background: "light-dark(#e8f0fe,#16294f)", color: "light-dark(#0d43b8,#9dc2ff)" },
  teal: { background: "light-dark(#e3f6f1,#0d2f2a)", color: "light-dark(#06705e,#5eead4)" },
  violet: { background: "light-dark(#efedfd,#241d4d)", color: "light-dark(#5f3fe0,#c4b5fd)" },
  amber: { background: "light-dark(#fdf3e0,#3a2c10)", color: "light-dark(#92600d,#f2c169)" },
  navy: { background: "#0c1a36", color: "#fff" },
  danger: { background: "light-dark(#fdeef1,#3a1622)", color: "light-dark(#b02a45,#ff9db2)" },
  success: { background: "light-dark(#e6f5ec,#0f2c1c)", color: "light-dark(#14663a,#7fe3ae)" },
  quiet: { background: "light-dark(#edf1f8,#1b2947)", color: "light-dark(#5d6d8c,#a9b8d2)" },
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
    <span className={cn("nz-pill2", className)} style={PILL[tone]}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** بطاقة قسم الديمو: nz-tcard بهيدر nz-card-head وبلاطة h-ic. */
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
    <section
      aria-label={ariaLabel ?? title}
      className={cn("nz-tcard overflow-hidden", className)}
      style={{ padding: 0, border: "1px solid light-dark(#e2e8f4,#263453)" }}
    >
      <div
        className="nz-card-head flex-wrap"
        style={{ padding: "1.15rem 1.2rem .85rem", marginBottom: 0, borderBottom: "1px solid light-dark(#edf1f8,#1b2947)" }}
      >
        {icon ? (
          <span className="h-ic" style={TILE[tone]} aria-hidden="true">
            <DemoIcon name={icon} size={22} />
          </span>
        ) : null}
        <div className="min-w-0">
          <h3>{title}</h3>
          {subtitle ? <p className="nz-card-sub">{subtitle}</p> : null}
        </div>
        {action ? (
          <div className="flex flex-wrap items-center gap-2" style={{ marginInlineStart: "auto" }}>
            {action}
          </div>
        ) : null}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** حالة فارغة الديمو: nz-empty بأيقونة كبيرة وجملة وإجراء اختياري. */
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
    <div className={cn("nz-empty", className)}>
      <span className="eic">
        <IconTile icon={icon} tone={tone} size="lg" />
      </span>
      <p className="text-sm font-extrabold" style={{ color: "inherit" }}>
        {title}
      </p>
      {body ? (
        <p className="mx-auto mt-1 max-w-md text-sm leading-7" style={{ color: "light-dark(#5d6d8c,#a9b8d2)" }}>
          {body}
        </p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** شريط تقدّم الديمو nz-bar (نسبة حقيقية من البيانات، تُقصّ 0–100). */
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
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("nz-bar w-full", className)}
    >
      <i style={{ width: `${pct}%`, background: TONE_SOLID[tone] }} />
    </div>
  );
}

/** أفاتار حروف بلون الديمو الصلب (nz-stu-av) — بلا صور خارجية. */
export function AvatarInitials({ name, tone = "blue", size = 34, className }: { name: string; tone?: TeacherTone; size?: number; className?: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "؟";
  return (
    <span
      aria-hidden="true"
      className={cn("nz-stu-av", className)}
      style={{ background: tone === "amber" ? "#b45309" : TONE_SOLID[tone], marginInlineEnd: 0, width: size, height: size, fontSize: size >= 48 ? ".95rem" : undefined }}
    >
      {initials}
    </span>
  );
}
