import Link from "next/link";
import { formatNumber } from "@/lib/utils";

/** عناصر واجهة مشتركة لمركز تحكم المالك فوق Design System المنصة. */

export function PageHead({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Stat({ label, value, detail, href, delta }: { label: string; value: number | string; detail?: string; href?: string; delta?: number | null }) {
  const body = (
    <>
      <p className="text-sm font-bold text-ink-muted">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tracking-tight text-ink tabular-nums">
        {typeof value === "number" ? formatNumber(value) : value}
      </p>
      <p className="mt-1 text-xs text-ink-muted">
        {detail}
        {delta !== undefined && delta !== null ? (
          <span className={delta >= 0 ? "font-bold text-success-700" : "font-bold text-danger-700"}>
            {" "}({delta >= 0 ? "+" : ""}{formatNumber(delta)}% عن الفترة السابقة)
          </span>
        ) : null}
      </p>
    </>
  );
  const className = "card block p-5 transition-colors hover:border-line-strong";
  return href ? <Link href={href} className={className}>{body}</Link> : <article className={className}>{body}</article>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="empty-state">
      <p className="font-bold text-ink">{title}</p>
      {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
    </div>
  );
}

export function Pagination({ basePath, page, pages, searchParams }: { basePath: string; page: number; pages: number; searchParams: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const link = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) if (value && key !== "page") params.set(key, value);
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };
  return (
    <nav aria-label="ترقيم الصفحات" className="flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link className="btn btn-secondary" href={link(page - 1)}>السابق</Link> : <span />}
      <span className="text-ink-muted tabular-nums">صفحة {formatNumber(page)} من {formatNumber(pages)}</span>
      {page < pages ? <Link className="btn btn-secondary" href={link(page + 1)}>التالي</Link> : <span />}
    </nav>
  );
}

export function Tone({ tone, children }: { tone: "success" | "warning" | "danger" | "quiet" | "sky"; children: React.ReactNode }) {
  const map = { success: "badge-success", warning: "badge-warning", danger: "badge-danger", quiet: "badge-quiet", sky: "badge-sky" } as const;
  return <span className={`badge ${map[tone]}`}>{children}</span>;
}

export function FilterForm({ action, children }: { action: string; children: React.ReactNode }) {
  return (
    <form action={action} method="get" className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      {children}
      <div className="flex items-end gap-2">
        <button type="submit" className="btn btn-primary">تطبيق</button>
        <Link href={action} className="btn btn-ghost">مسح</Link>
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
