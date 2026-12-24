import Link from "next/link";
import { Inbox, type LucideIcon } from "lucide-react";
import { formatNumber } from "@/lib/utils";

/**
 * عناصر واجهة مشتركة لمركز تحكم المالك — هوية نظملي المعتمدة:
 * أزرق كهربائي/ملكي، أخضر مزرق، بنفسجي ناعم، كحلي #0C1A36،
 * بطاقات بيضاء دقيقة على خلفية دافئة، أيقونات خطية lucide بس.
 */

export type OwnerTone = "brand" | "teal" | "violet" | "navy";

const TONE_TILE: Record<OwnerTone, string> = {
  brand: "bg-brand-soft text-brand-deep dark:bg-blue-950 dark:text-blue-300",
  teal: "bg-[#e6f7f3] text-[#067a68] dark:bg-[#0b2e2a] dark:text-[#5eead4]",
  violet: "bg-[#efedfd] text-[#5546c4] dark:bg-[#241a45] dark:text-[#c4b5fd]",
  navy: "bg-navy text-white dark:bg-blue-950 dark:text-blue-200",
};

export function PageHead({
  title,
  description,
  eyebrow = "مركز تحكم المالك",
  children,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-extrabold tracking-wide text-brand dark:text-blue-400">{eyebrow}</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">{description}</p>
        ) : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  detail,
  href,
  delta,
  icon: Icon,
  tone = "brand",
}: {
  label: string;
  value: number | string;
  detail?: string;
  href?: string;
  delta?: number | null;
  icon?: LucideIcon;
  tone?: OwnerTone;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-ink-muted">{label}</span>
        {Icon ? (
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-control ${TONE_TILE[tone]}`}
          >
            <Icon size={18} aria-hidden="true" />
          </span>
        ) : null}
      </span>
      <span className="mt-2 block text-3xl font-extrabold tracking-tight text-ink tabular-nums">
        {typeof value === "number" ? formatNumber(value) : value}
      </span>
      <span className="mt-1 block text-xs leading-5 text-ink-muted">
        {detail}
        {delta !== undefined && delta !== null ? (
          <span
            className={
              delta >= 0
                ? "font-bold text-success-700 dark:text-success-100"
                : "font-bold text-danger-700 dark:text-danger-100"
            }
          >
            {" "}
            ({delta >= 0 ? "+" : ""}
            {formatNumber(delta)}% عن الفترة السابقة)
          </span>
        ) : null}
      </span>
    </>
  );
  const className =
    "card block p-5 transition-colors hover:border-blue-300 dark:hover:border-blue-800";
  return href ? (
    <Link href={href} className={className}>
      {body}
    </Link>
  ) : (
    <article className={className}>{body}</article>
  );
}

/** بطاقة قسم دقيقة بعنوان ووصف وإجراء اختياري — بديل article.card المكررة. */
export function SectionCard({
  title,
  description,
  icon: Icon,
  tone = "brand",
  action,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  tone?: OwnerTone;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <article className={`card p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-control ${TONE_TILE[tone]}`}
            >
              <Icon size={18} aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-ink">{title}</h2>
            {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="empty-state">
      <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-control bg-brand-soft text-brand-deep dark:bg-blue-950 dark:text-blue-300">
        <Icon size={20} aria-hidden="true" />
      </span>
      <p className="font-bold text-ink">{title}</p>
      {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
    </div>
  );
}

export function Pagination({
  basePath,
  page,
  pages,
  searchParams,
}: {
  basePath: string;
  page: number;
  pages: number;
  searchParams: Record<string, string | undefined>;
}) {
  if (pages <= 1) return null;
  const link = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams))
      if (value && key !== "page") params.set(key, value);
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };
  return (
    <nav aria-label="ترقيم الصفحات" className="flex items-center justify-between gap-3 text-sm">
      {page > 1 ? (
        <Link className="btn btn-secondary" href={link(page - 1)}>
          السابق
        </Link>
      ) : (
        <span />
      )}
      <span className="text-ink-muted tabular-nums">
        صفحة {formatNumber(page)} من {formatNumber(pages)}
      </span>
      {page < pages ? (
        <Link className="btn btn-secondary" href={link(page + 1)}>
          التالي
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function Tone({
  tone,
  children,
}: {
  // "sky" اسم قديم من lib/owner-ops — بيترسم بهوية brand لحد ما الليب تتحدث.
  tone: "success" | "warning" | "danger" | "quiet" | "brand" | "teal" | "violet" | "sky";
  children: React.ReactNode;
}) {
  const map = {
    success: "badge-success",
    warning: "badge-warning",
    danger: "badge-danger",
    quiet: "badge-quiet",
    brand:
      "border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200",
    sky: "border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200",
    teal: "border-[#b7e8dd] bg-[#e6f7f3] text-[#067a68] dark:border-[#134e44] dark:bg-[#0b2e2a] dark:text-[#5eead4]",
    violet:
      "border-[#d6d0fa] bg-[#efedfd] text-[#5546c4] dark:border-[#3b2d7a] dark:bg-[#241a45] dark:text-[#c4b5fd]",
  } as const;
  return <span className={`badge ${map[tone]}`}>{children}</span>;
}

export function FilterForm({
  action,
  children,
}: {
  action: string;
  children: React.ReactNode;
}) {
  return (
    <form
      action={action}
      method="get"
      className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {children}
      <div className="flex items-end gap-2">
        <button type="submit" className="btn btn-primary">
          تطبيق
        </button>
        <Link href={action} className="btn btn-ghost">
          مسح
        </Link>
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

/** تبويبات أقسام مدمجة في تنقّل الديمو (19 قسمًا) — الصفحات الأصلية باقية بروابطها. */
export function SectionTabs({
  items,
  active,
}: {
  items: { href: string; label: string }[];
  active: string;
}) {
  return (
    <nav aria-label="أقسام مرتبطة" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === active ? "page" : undefined}
          className={`flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition-colors ${
            item.href === active
              ? "border-blue-300 bg-brand-soft text-navy dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100"
              : "border-line bg-surface text-ink-soft hover:text-ink"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
