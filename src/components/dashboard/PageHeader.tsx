"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, type LucideIcon } from "lucide-react";
import type { TeacherTone } from "@/components/dashboard/TeacherUI";

/**
 * رأس صفحة المدرس — نقل حرفي من head() في الديمو v10:
 * شريط «رجوع للرئيسية» في كل قسم غير الرئيسية، عنوان 1.65rem وأيقونته
 * بعده، سطر شرح، وإجراءات على الجهة التانية (.sp). لا بلاطة أيقونة
 * ولا eyebrow كما كان في إعادة البناء.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
  icon: Icon,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
  icon?: LucideIcon;
  tone?: TeacherTone;
}) {
  const pathname = usePathname();
  return (
    <>
      {pathname !== "/dashboard" ? (
        <Link href="/dashboard" className="nz-back-bar">
          <ArrowRight size={16} aria-hidden="true" />
          رجوع للرئيسية
        </Link>
      ) : null}
      <header className="nz-page-head">
        <div className="min-w-0">
          <h1>
            {title}
            {Icon ? <Icon size={26} strokeWidth={2} aria-hidden="true" /> : null}
          </h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {actions ? <div className="sp">{actions}</div> : null}
      </header>
    </>
  );
}
