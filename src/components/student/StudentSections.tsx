"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import StudentBack from "@/components/student/StudentBack";
import StudentSignOut from "@/components/student/StudentSignOut";

/**
 * تنقّل الطالب بين أقسامه: لون واحد هادئ، بلا أيقونة جنب كل عنوان وبلا
 * لون مختلف لكل قسم. نسختان: قائمة أقسام في الرئيسية، وعنوان القسم الحالي
 * مع زر الرجوع في بقية الصفحات عشان الطالب يعرف هو فين.
 */
/** الأقسام الرئيسية الـ13 المعتمدة، بترتيبها المعتمد. */
export const STUDENT_SECTIONS = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك" },
  { href: "/student/today#review", label: "أخطائي", hint: "راجع غلطاتك" },
  { href: "/student/material", label: "موادي", hint: "ملفاتك وملخصاتك" },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر" },
  { href: "/student/billing", label: "اشتراكي والتفعيل", hint: "الباقة والتفعيل" },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان" },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق" },
  { href: "/student/bank", label: "بنك الأسئلة", hint: "حلّ سؤال ورا سؤال" },
  { href: "/student/chat", label: "مساعد المذاكرة", hint: "اسأل من بنك الأسئلة" },
  { href: "/student/study-plan", label: "خطط المذاكرة", hint: "لحد الامتحان" },
  { href: "/student/review-week", label: "جدول المراجعة", hint: "أسبوعك مقسّم" },
  { href: "/student/exam-round", label: "جولة امتحان", hint: "على وقتك" },
  { href: "/student/ministry-practice", label: "تدريب أسئلة الوزارة", hint: "إجابة مكتوبة" },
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
  // الحل والنتيجة تحت «كويز جديد» في ذهن الطالب، حتى لو الرابط فيه معرّف الجلسة.
  if (base === "/student/quiz/new") return pathname.startsWith("/student/quiz/");
  if (pathname === base || pathname.startsWith(`${base}/`)) return true;
  // مسارات متداخلة أو معاينات بتنتهي بنفس اسم القسم بتتحسب عليه.
  const slug = base.split("/").pop() ?? "";
  if (slug && pathname.split("/").pop() === slug) return true;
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
  // علامة إن الطالب اتنقل جوه المنصة، عشان زر الرجوع يرجع خطوة حقيقية
  // بدل ما يطلع بره لو دخل من رابط مباشر.
  useEffect(() => {
    try { sessionStorage.setItem("student-nav", "1"); } catch { /* ignore */ }
  }, [pathname]);

  if (variant === "bar") {
    // القسم مش صفحة من صفحات كتير: مفيش شريط بيعرض باقي الأقسام هنا.
    // اللي بيظهر زر الرجوع واسم القسم الحالي بس، فالطالب يعرف هو فين
    // ويرجع خطوة من غير ما الشريط يزحم الصفحة.
    const current = STUDENT_SECTIONS.find((section) => isActive(pathname, section.href));
    return (
      <nav aria-label="القسم" className={className}>
        <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <StudentBack />
            {current ? (
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold leading-6 text-ink">{current.label}</p>
                <p className="truncate text-caption leading-5 text-ink-muted">{current.hint}</p>
              </div>
            ) : null}
          </div>
          <StudentSignOut />
        </div>
      </nav>
    );
  }

  return (
    <nav aria-label="أقسامك" className={className}>
      <h2 className="text-base font-extrabold text-ink">أقسامك</h2>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {STUDENT_SECTIONS.map((section) => {
          const active = isActive(pathname, section.href);
          return (
            <li key={section.href}>
              <Link
                href={section.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 h-full flex-col justify-center gap-0.5 card px-3.5 py-3 transition-colors hover:border-line-strong hover:bg-surface-muted",
                  active ? "border-transparent bg-surface-muted" : ""
                )}
              >
                <span className="text-sm font-bold leading-6 text-ink">{section.label}</span>
                <span className="text-caption leading-5 text-ink-muted">{section.hint}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
