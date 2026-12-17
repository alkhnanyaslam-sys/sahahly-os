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

/**
 * لون لكل قسم: نفس التشبّع ونفس الإضاءة، فالستة يقرأون كعائلة واحدة،
 * واللون ثابت في الشبكة والشريط وصفحة القسم نفسها.
 */
export const STUDENT_SECTIONS = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك", icon: Sunrise,
    color: { strong: "#B8701E", deep: "#8C5617", mid: "#F5CFA3", tint: "#FEF5EC" } },
  { href: "/student/today#review", label: "أخطائي", hint: "راجع غلطاتك", icon: RotateCcw,
    color: { strong: "#B81E2B", deep: "#8C1721", mid: "#F5A3AA", tint: "#FEECED" } },
  { href: "/student/material", label: "موادي", hint: "ملفاتك وملخصاتك", icon: FileText,
    color: { strong: "#1E85B8", deep: "#17658C", mid: "#A3DAF5", tint: "#ECF8FE" } },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر", icon: Wallet,
    color: { strong: "#1EB885", deep: "#178C65", mid: "#A3F5DA", tint: "#ECFEF8" } },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان", icon: Tent,
    color: { strong: "#921EB8", deep: "#6F178C", mid: "#E0A3F5", tint: "#F9ECFE" } },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق", icon: PlayCircle,
    color: { strong: "#1E45B8", deep: "#17348C", mid: "#A3B8F5", tint: "#ECF0FE" } },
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
      <nav aria-label="أقسامك" className={className}>
        <ul className="flex flex-wrap items-center gap-2">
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
                    active ? "" : "border-line bg-surface text-ink-soft hover:text-ink"
                  )}
                  style={
                    active
                      ? { backgroundColor: section.color.tint, borderColor: section.color.mid, color: section.color.deep }
                      : undefined
                  }
                >
                  <Icon size={18} style={{ color: active ? section.color.strong : undefined }} className={active ? "" : "text-ink-muted"} aria-hidden="true" />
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
                <span
                  className="flex size-11 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: section.color.tint,
                    color: section.color.strong,
                    boxShadow: `inset 0 0 0 1px ${section.color.mid}`,
                  }}
                >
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
