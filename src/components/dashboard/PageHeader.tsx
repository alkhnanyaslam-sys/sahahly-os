import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { IconTile, type TeacherTone } from "@/components/dashboard/TeacherUI";

/**
 * رأس موحّد لكل صفحات المدرس (الديمو المعتمد): بلاطة أيقونة ملوّنة،
 * عنوان كحلي عريض، سطر شرح واحد، وأزرار على الجهة التانية.
 * أي صفحة جديدة تبدأ من هنا بدل ما تخترع شكلها.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
  icon,
  tone = "blue",
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
  icon?: LucideIcon;
  tone?: TeacherTone;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3.5">
        {icon ? <IconTile icon={icon} tone={tone} size="lg" className="hidden sm:flex" /> : null}
        <div className="min-w-0">
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1 className="text-[1.625rem] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-1 max-w-2xl text-sm leading-7 text-ink-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}
