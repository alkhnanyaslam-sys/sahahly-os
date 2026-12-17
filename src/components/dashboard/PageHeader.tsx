import type { ReactNode } from "react";

/**
 * رأس موحّد لكل صفحات الكونسول: عنوان، سطر واحد يشرح الصفحة، وأزرار على الجهة التانية.
 * أي صفحة جديدة تبدأ من هنا بدل ما تخترع شكلها.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold leading-tight text-ink">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm leading-6 text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
