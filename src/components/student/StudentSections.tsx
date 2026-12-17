"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, PlayCircle, RotateCcw, Sunrise, Tent, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * تنقّل الطالب بين أقسامه.
 *
 * نفس لغة الصناديق المستخدمة في أقسام الصفحة العامة: مربّع أيقونة ٤٤ بكسل،
 * لون واحد (sky)، ونفس نسب الكارت. نسختان: شبكة في الصفحة الرئيسية،
 * وشريط رفيع في بقية صفحات الطالب.
 */

export const STUDENT_SECTIONS = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك", icon: Sunrise },
  { href: "/student/today#review", label: "أخطائي", hint: "راجع غلطاتك", icon: RotateCcw },
  { href: "/student/material", label: "موادي", hint: "ملفاتك وملخصاتك", icon: FileText },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر", icon: Wallet },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان", icon: Tent },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق", icon: PlayCircle },
] as const;

function isActive(pathname: string, href: string): boolean {
  const base = href.split("#")[0]!;
  if (base === "/student/today") return pathname === "/student/today" && !href.includes("#");
  return pathname === base || pathname.startsWith(`${base}/`);
}

export default function StudentSections({
  variant = "grid",
  className,
}: {
  variant?: "grid" | "bar";
  className?: string;
}) {
  const pathname = usePathname() ?? "";

  if (variant === "bar") {
    return (
      <nav aria-label="أقسامك" className={cn("-mx-4 mt-4 overflow-x-auto px-4 lg:mx-0 lg:px-0", className)}>
        <ul className="flex w-max items-center gap-2 lg:w-auto lg:flex-wrap">
          {STUDENT_SECTIONS.map((section) => {
            const Icon = section.icon;
            const active = isActive(pathname, section.href);
            return (
              <li key={section.href}>
                <Link
                  href={section.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "border-sky-200 bg-sky-50 text-sky-800"
                      : "border-line bg-surface text-ink-soft hover:text-ink"
                  )}
                >
                  <Icon size={18} className={active ? "text-sky-600" : "text-ink-muted"} aria-hidden="true" />
                  {section.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="أقسامك" className={className}>
      <ul className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
        {STUDENT_SECTIONS.map((section) => {
          const Icon = section.icon;
          const active = isActive(pathname, section.href);
          return (
            <li key={section.href}>
              <Link
                href={section.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "card flex h-full flex-col gap-2 p-3 transition-colors lg:p-4",
                  active ? "ring-1 ring-inset ring-sky-200" : "hover:bg-surface-muted"
                )}
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
                  <Icon size={21} aria-hidden="true" />
                </span>
                <span className="text-sm font-bold leading-tight text-ink">{section.label}</span>
                <span className="hidden text-xs leading-5 text-ink-muted sm:block">{section.hint}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
