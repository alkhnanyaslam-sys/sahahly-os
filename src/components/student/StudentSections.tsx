"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  ArrowLeft,
  Bell,
  BookMarked,
  BookOpenCheck,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FolderOpen,
  History,
  Landmark,
  LibraryBig,
  MessagesSquare,
  NotebookPen,
  Route,
  Settings,
  Sparkles,
  Sun,
  TentTree,
  Timer,
  TriangleAlert,
  UserPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import StudentBack from "@/components/student/StudentBack";
import StudentSignOut from "@/components/student/StudentSignOut";
import { ToneTile, type Tone } from "@/components/student/StudentUI";

/**
 * أقسام الطالب الـ22 المعتمدة بترتيبها المعتمد، كل قسم بأيقونة خطية
 * ولون من الهوية (أزرق/أخضر مزرق/بنفسجي). نفس التعريف بيغذّي الشريط
 * الجانبي الكحلي وشبكة اللوحة وتنقّل الموبايل، فمفيش نسختين بيختلفوا.
 * الترتيب ثابت حرفيًا في الشريط والشبكة والدرج، من غير إعادة تجميع.
 */
export interface StudentSection {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: Tone;
  group: "رحلتك" | "التدريب" | "حسابك";
}

export const STUDENT_SECTIONS: readonly StudentSection[] = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك", icon: Sun, tone: "teal", group: "رحلتك" },
  { href: "/student/lessons", label: "دروسي", hint: "مواعيد دروسك", icon: NotebookPen, tone: "blue", group: "رحلتك" },
  { href: "/student/material", label: "موادي", hint: "موادك وملفاتك", icon: FolderOpen, tone: "violet", group: "رحلتك" },
  { href: "/student/bank", label: "بنك الأسئلة", hint: "حلّ سؤال ورا سؤال", icon: LibraryBig, tone: "teal", group: "التدريب" },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق", icon: Sparkles, tone: "blue", group: "التدريب" },
  { href: "/student/exam-round", label: "جولة امتحان", hint: "على وقتك", icon: Timer, tone: "violet", group: "التدريب" },
  { href: "/student/ministry-practice", label: "تدريب على أسئلة الوزارة", hint: "إجابة مكتوبة", icon: Landmark, tone: "blue", group: "التدريب" },
  { href: "/student/ministry-library", label: "مكتبة الوزارة", hint: "الكتب الرسمية", icon: BookMarked, tone: "teal", group: "التدريب" },
  { href: "/student/mistakes", label: "أخطائي", hint: "راجع غلطاتك", icon: TriangleAlert, tone: "violet", group: "رحلتك" },
  { href: "/student/results", label: "سجل النتائج", hint: "نتائجك اللي فاتت", icon: History, tone: "blue", group: "رحلتك" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", icon: BookOpenCheck, tone: "teal", group: "رحلتك" },
  { href: "/student/homework", label: "واجبات المدرس", hint: "تكليفات مدرسك", icon: ClipboardCheck, tone: "violet", group: "رحلتك" },
  { href: "/student/join-teacher", label: "الانضمام لمدرس", hint: "برابط أو كود الدعوة", icon: UserPlus, tone: "blue", group: "حسابك" },
  { href: "/student/chat", label: "مساعد المذاكرة", hint: "اسأل من بنك الأسئلة", icon: MessagesSquare, tone: "violet", group: "التدريب" },
  { href: "/student/study-plan", label: "خطط المذاكرة", hint: "لحد الامتحان", icon: Route, tone: "teal", group: "رحلتك" },
  { href: "/student/review-week", label: "جدول المراجعة", hint: "أسبوعك مقسّم", icon: CalendarRange, tone: "blue", group: "رحلتك" },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان", icon: TentTree, tone: "violet", group: "رحلتك" },
  { href: "/student/notifications", label: "الإشعارات", hint: "آخر التنبيهات", icon: Bell, tone: "blue", group: "حسابك" },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر", icon: CreditCard, tone: "teal", group: "حسابك" },
  { href: "/student/billing", label: "اشتراكي والتفعيل", hint: "الباقة والتفعيل", icon: ClipboardList, tone: "violet", group: "حسابك" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بياناتك وصفك", icon: UserRound, tone: "blue", group: "حسابك" },
  { href: "/student/settings", label: "الإعدادات", hint: "المظهر والإتاحة والحساب", icon: Settings, tone: "teal", group: "حسابك" },
] as const;

export const SECTION_GROUPS = ["رحلتك", "التدريب", "حسابك"] as const;

/** أيقونات صفحات بره الـ13 (دروس/ملخصات) لنفس لغة الشكل. */
export const EXTRA_SECTION_ICONS = { lessons: NotebookPen, summaries: BookOpenCheck } as const;

/**
 * مولّد الملخصات جوّه «موادي» مش صندوق لوحده، فصفحات الملخصات
 * بتضلّي «موادي» عشان الطالب يعرف هو فين.
 */
const SECTION_EXTRAS: Record<string, readonly string[]> = {};

export function isSectionActive(pathname: string, href: string): boolean {
  const base = href.split("#")[0]!;
  // الحل والنتيجة تحت «كويز جديد»، وحل تكليف المدرس تحت «واجبات المدرس».
  if (base === "/student/quiz/new") return pathname.startsWith("/student/quiz/");
  if (base === "/student/homework") return pathname.startsWith("/student/assessments/");
  if (pathname === base || pathname.startsWith(`${base}/`)) return true;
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
    // شريط الصفحة: رجوع + اسم القسم الحالي بأيقونته + خروج.
    const current = STUDENT_SECTIONS.find((section) => isSectionActive(pathname, section.href));
    return (
      <nav aria-label="القسم" className={className}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <StudentBack />
            {current ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <ToneTile icon={current.icon} tone={current.tone} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold leading-5 text-ink">{current.label}</p>
                  <p className="truncate text-caption leading-5 text-ink-muted">{current.hint}</p>
                </div>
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
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold text-ink">أقسامك</h2>
        <p className="text-caption text-ink-muted">كل قسم صفحة لوحده، والرجوع خطوة لورا دايمًا.</p>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        {STUDENT_SECTIONS.map((section) => {
          const active = isSectionActive(pathname, section.href);
          return (
            <li key={section.href}>
              <Link
                href={section.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "card card-hover group flex h-full min-h-[5.5rem] items-start gap-3 px-3.5 py-3.5",
                  active && "border-line-strong"
                )}
                style={active ? { backgroundColor: "var(--primary-soft)" } : undefined}
              >
                <ToneTile icon={section.icon} tone={section.tone} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold leading-6 text-ink">{section.label}</span>
                  <span className="block text-caption leading-5 text-ink-muted">{section.hint}</span>
                </span>
                <ArrowLeft
                  size={15}
                  aria-hidden="true"
                  className="mt-1 shrink-0 text-ink-muted transition-transform group-hover:-translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
