"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, PenLine, PlayCircle, RotateCcw, Sunrise, Tent, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import StudentBack from "@/components/student/StudentBack";
import { SECTION_PALETTE } from "@/config/palette";

/**
 * تنقّل الطالب بين أقسامه.
 *
 * نفس لغة الصناديق المستخدمة في أقسام الصفحة العامة: مربّع أيقونة 44 بكسل،
 * لون واحد (sky)، ونفس نسب الكارت. نسختان: شبكة في الصفحة الرئيسية،
 * وشريط رفيع في بقية صفحات الطالب.
 */

/**
 * لون لكل قسم: نفس التشبّع ونفس الإضاءة، فالستة يقرأون كعائلة واحدة،
 * واللون ثابت في الشبكة والشريط وصفحة القسم نفسها.
 */
export const STUDENT_SECTIONS = [
  { href: "/student/today", label: "النهاردة", art: "/brand/sections/today.svg", hint: "خطتك وأخطاؤك", icon: Sunrise,
    color: SECTION_PALETTE.amber },
  { href: "/student/today#review", label: "أخطائي", art: "/brand/sections/mistakes.svg", hint: "راجع غلطاتك", icon: RotateCcw,
    color: SECTION_PALETTE.rose },
  { href: "/student/material", label: "موادي", art: "/brand/sections/materials.svg", hint: "ملفاتك وملخصاتك", icon: FileText,
    color: SECTION_PALETTE.cyan },
  { href: "/student/payments", label: "المدفوعات", art: "/brand/sections/payments.svg", hint: "اشتراك الشهر", icon: Wallet,
    color: SECTION_PALETTE.emerald },
  { href: "/student/camp", label: "المعسكر", art: "/brand/sections/camp.svg", hint: "خطة الامتحان", icon: Tent,
    color: SECTION_PALETTE.violet },
  { href: "/student/quiz/new", label: "كويز جديد", art: "/brand/sections/quiz.svg", hint: "أسئلة في دقائق", icon: PlayCircle,
    color: SECTION_PALETTE.indigo },
  { href: "/student/study-plan", label: "خطط المذاكرة", art: "/brand/sections/camp.svg", hint: "لحد الامتحان", icon: PlayCircle,
    color: SECTION_PALETTE.indigo },
  { href: "/student/review-week", label: "جدول المراجعة", art: "/brand/sections/mistakes.svg", hint: "أسبوعك مقسّم", icon: PlayCircle,
    color: SECTION_PALETTE.violet },
  { href: "/student/exam-round", label: "جولة امتحان", art: "/brand/sections/quiz.svg", hint: "على وقتك", icon: PlayCircle,
    color: SECTION_PALETTE.emerald },
  { href: "/student/ministry-practice", label: "تدريب على أسئلة الوزارة", art: "/brand/sections/quiz.svg", hint: "إجابة مكتوبة", icon: PenLine,
    color: SECTION_PALETTE.amber },
] as const;

/** الأقسام اللي بتظهر كصناديق في الشبكة (المكتبة شريط بس). */
export const GRID_SECTIONS = STUDENT_SECTIONS.filter((section) => !("barOnly" in section && section.barOnly));

/**
 * مولّد الملخصات جوّه «موادي» مش صندوق سابع: الستة متوازنين في الشبكة،
 * فصفحات الملخصات بتضلّي «موادي» مضيئة عشان الطالب يعرف هو فين.
 */
const SECTION_EXTRAS: Record<string, readonly string[]> = {
  "/student/material": ["/student/summaries"],
};

function isActive(pathname: string, href: string): boolean {
  const base = href.split("#")[0]!;
  if (base === "/student/today") return pathname === "/student/today" && !href.includes("#");
  if (pathname === base || pathname.startsWith(`${base}/`)) return true;
  return (SECTION_EXTRAS[base] ?? []).some(
    (extra) => pathname === extra || pathname.startsWith(`${extra}/`)
  );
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
    // الشريط ده هو اللي كان بيعيد قايمة الأقسام كاملة على كل صفحة، فتقرا عند
    // الطالب كأن الأقسام اتفتحت تاني. بقى: زرار رجوع + اسم القسم الحالي،
    // وتحته سطر واحد بيتزحلق بالعرض بدل ما يلفّ على ٣-٤ سطور.
    const current = STUDENT_SECTIONS.find((section) => isActive(pathname, section.href));
    return (
      <nav aria-label="أقسامك" className={className}>
        <div className="flex items-center gap-2">
          <StudentBack />
          <p className="min-w-0 truncate text-sm font-bold text-ink">{current?.label ?? "أقسامك"}</p>
        </div>
        <ul className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
          {STUDENT_SECTIONS.map((section) => {
            const Icon = section.icon;
            const active = isActive(pathname, section.href);
            return (
              <li key={section.href}>
                <Link
                  href={section.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-semibold transition-colors",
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
                  "card flex h-full flex-col gap-1.5 p-2 transition-colors lg:p-3",
                  active ? "ring-1 ring-inset ring-sky-200" : "hover:bg-surface-muted"
                )}
              >
                <Image
                  src={section.art}
                  alt=""
                  width={640}
                  height={400}
                  aria-hidden="true"
                  className="h-auto w-full rounded-lg"
                  style={{ backgroundColor: section.color.tint }}
                />
                <span className="mt-1 flex items-center gap-1.5">
                  <Icon size={14} style={{ color: section.color.strong }} aria-hidden="true" />
                  <span className="text-sm font-bold leading-tight text-ink">{section.label}</span>
                </span>
                <span className="hidden text-xs leading-5 text-ink-muted sm:block">{section.hint}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
