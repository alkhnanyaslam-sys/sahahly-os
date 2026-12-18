import type { ReactNode } from "react";

/**
 * رأس موحّد لكل صفحات الكونسول: عنوان، سطر واحد يشرح الصفحة، وأزرار على الجهة التانية.
 * أي صفحة جديدة تبدأ من هنا بدل ما تخترع شكلها.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">{eyebrow}</p>
        ) : null}
        <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-body text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
