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
          <p className="eyebrow">{eyebrow}</p>
        ) : null}
        <h1 className="title mt-1">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-body text-ink-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}
