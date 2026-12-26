import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import DemoIcon, { type DemoIconName } from "@/components/DemoIcon";

/**
 * قطع واجهة الطالب منقولة حرفيًا من ديمو v10:
 * page-head / sec-title / card-head / empty / metric / h-ic.
 * البيانات الحقيقية بتيجي من الصفحات زي ما هي؛ الشكل بس هو المنقول.
 * الأيقونة اسم من أيقونات الديمو بس — مفيش مكوّن أيقونة بيتبعت ويتتجاهل.
 */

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
  demoIcon?: DemoIconName;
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
  demoIcon,
  title,
  description,
  action,
  className,
}: {
  demoIcon?: DemoIconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("card", className)}>
      <div className="empty">
        <span className="eic" aria-hidden="true">
          {demoIcon ? <DemoIcon name={demoIcon} /> : null}
        </span>
        <b style={{ color: "var(--d-ink)" }}>{title}</b>
        {description ? <p className="small" style={{ marginTop: ".35rem" }}>{description}</p> : null}
        {action ? <div style={{ marginTop: "1rem" }}>{action}</div> : null}
      </div>
    </section>
  );
}
