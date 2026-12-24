"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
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
import type { Tone } from "@/components/student/StudentUI";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";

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
  /** أيقونة الديمو الحرفية من STUDENT_NAV. */
  demoIcon: DemoIconName;
  tone: Tone;
  group: "رحلتك" | "التدريب" | "حسابك";
}

export const STUDENT_SECTIONS: readonly StudentSection[] = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك", icon: Sun, demoIcon: "home", tone: "teal", group: "رحلتك" },
  { href: "/student/lessons", label: "دروسي", hint: "مواعيد دروسك", icon: NotebookPen, demoIcon: "play", tone: "blue", group: "رحلتك" },
  { href: "/student/material", label: "موادي", hint: "موادك وملفاتك", icon: FolderOpen, demoIcon: "book", tone: "violet", group: "رحلتك" },
  { href: "/student/bank", label: "بنك الأسئلة", hint: "حلّ سؤال ورا سؤال", icon: LibraryBig, demoIcon: "database", tone: "teal", group: "التدريب" },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق", icon: Sparkles, demoIcon: "bolt", tone: "blue", group: "التدريب" },
  { href: "/student/exam-round", label: "جولة امتحان", hint: "على وقتك", icon: Timer, demoIcon: "clipboard", tone: "violet", group: "التدريب" },
  { href: "/student/ministry-practice", label: "تدريب على أسئلة الوزارة", hint: "إجابة مكتوبة", icon: Landmark, demoIcon: "grad", tone: "blue", group: "التدريب" },
  { href: "/student/ministry-library", label: "مكتبة الوزارة", hint: "الكتب الرسمية", icon: BookMarked, demoIcon: "landmark", tone: "teal", group: "التدريب" },
  { href: "/student/mistakes", label: "أخطائي", hint: "راجع غلطاتك", icon: TriangleAlert, demoIcon: "target", tone: "violet", group: "رحلتك" },
  { href: "/student/results", label: "سجل النتائج", hint: "نتائجك اللي فاتت", icon: History, demoIcon: "bars", tone: "blue", group: "رحلتك" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", icon: BookOpenCheck, demoIcon: "doc", tone: "teal", group: "رحلتك" },
  { href: "/student/homework", label: "واجبات المدرس", hint: "تكليفات مدرسك", icon: ClipboardCheck, demoIcon: "pen", tone: "violet", group: "رحلتك" },
  { href: "/student/join-teacher", label: "الانضمام لمدرس", hint: "برابط أو كود الدعوة", icon: UserPlus, demoIcon: "users", tone: "blue", group: "حسابك" },
  { href: "/student/chat", label: "مساعد المذاكرة", hint: "اسأل من بنك الأسئلة", icon: MessagesSquare, demoIcon: "spark", tone: "violet", group: "التدريب" },
  { href: "/student/study-plan", label: "خطط المذاكرة", hint: "لحد الامتحان", icon: Route, demoIcon: "calendar", tone: "teal", group: "رحلتك" },
  { href: "/student/review-week", label: "جدول المراجعة", hint: "أسبوعك مقسّم", icon: CalendarRange, demoIcon: "clock", tone: "blue", group: "رحلتك" },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان", icon: TentTree, demoIcon: "flag", tone: "violet", group: "رحلتك" },
  { href: "/student/notifications", label: "الإشعارات", hint: "آخر التنبيهات", icon: Bell, demoIcon: "bell", tone: "blue", group: "حسابك" },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر", icon: CreditCard, demoIcon: "wallet", tone: "teal", group: "حسابك" },
  { href: "/student/billing", label: "اشتراكي والتفعيل", hint: "الباقة والتفعيل", icon: ClipboardList, demoIcon: "crown", tone: "violet", group: "حسابك" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بياناتك وصفك", icon: UserRound, demoIcon: "grad", tone: "blue", group: "حسابك" },
  { href: "/student/settings", label: "الإعدادات", hint: "المظهر والإتاحة والحساب", icon: Settings, demoIcon: "gear", tone: "teal", group: "حسابك" },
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
    // head() الديمو: «رجوع للرئيسية» في كل قسم ما عدا النهاردة وبنك الأسئلة.
    if (pathname === "/student/today" || pathname === "/student/bank") return null;
    return (
      <div className={cn("back-bar", className)}>
        <StudentBack />
      </div>
    );
  }

  // شبكة الأقسام بشكل qa الديمو (إجراءات سريعة) بأيقونات الديمو الحرفية.
  return (
    <nav aria-label="أقسامك" className={className}>
      <div className="sec-title">
        <div>
          <h2>أقسامك</h2>
          <p className="small muted">كل قسم صفحة لوحده، والرجوع خطوة لورا دايمًا.</p>
        </div>
      </div>
      <div className="qa">
        {STUDENT_SECTIONS.map((section) => {
          const active = isSectionActive(pathname, section.href);
          return (
            <Link
              key={section.href}
              href={section.href}
              aria-current={active ? "page" : undefined}
              style={{
                background: "var(--d-surface)",
                border: `1px solid ${active ? "var(--d-blue)" : "var(--d-line)"}`,
                borderRadius: 16,
                padding: "1rem .7rem",
                fontWeight: 700,
                fontSize: ".92rem",
                boxShadow: "var(--d-shadow)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: ".45rem",
                textAlign: "center",
                color: "var(--d-ink)",
              }}
            >
              <span
                className="qic"
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 14,
                  display: "grid",
                  placeItems: "center",
                  background:
                    section.tone === "teal"
                      ? "var(--d-teal-soft)"
                      : section.tone === "violet"
                        ? "var(--d-violet-soft)"
                        : "var(--d-blue-soft)",
                  color:
                    section.tone === "teal"
                      ? "var(--d-teal-d)"
                      : section.tone === "violet"
                        ? "var(--d-violet-d)"
                        : "var(--d-blue)",
                }}
              >
                <DemoIcon name={section.demoIcon} />
              </span>
              {section.label}
              <span className="small muted" style={{ fontWeight: 600 }}>{section.hint}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
