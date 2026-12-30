"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import StudentBack from "@/components/student/StudentBack";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";

export interface StudentSection {
  href: string;
  label: string;
  hint: string;
  demoIcon: DemoIconName;
}

export interface StudentSectionGroup extends StudentSection {
  children: readonly StudentSection[];
}

const s = (href: string, label: string, hint: string, demoIcon: DemoIconName): StudentSection => ({
  href,
  label,
  hint,
  demoIcon,
});

/**
 * تنقّل الطالب بعد التنظيف: 10 أقسام رئيسية فقط بدل قائمة طويلة متكررة.
 * كل وظيفة وكل رابط قديم محفوظ كتبويب داخل قسمه، فلا وظيفة تضيع.
 */
export const STUDENT_SECTION_GROUPS: readonly StudentSectionGroup[] = [
  {
    ...s("/student/today", "النهاردة", "خطتك وأخطاؤك", "home"),
    children: [s("/student/today", "النهاردة", "خطتك وأخطاؤك", "home")],
  },
  {
    ...s("/student/homework", "مدرسيني", "واجبات ومحاضرات مدرسينك", "users"),
    children: [
      s("/student/homework", "الواجبات والكويزات", "تكليفات مدرسك", "pen"),
      s("/student/video", "محاضرات الفيديو", "محاضرات مجموعتك", "play"),
      s("/student/lessons", "دروسي", "مواعيد دروسك", "calendar"),
      s("/student/join-teacher", "الانضمام لمدرس", "برابط أو كود الدعوة", "users"),
    ],
  },
  {
    ...s("/student/material", "موادي وملخصاتي", "موادك وملفاتك وملخصاتك", "book"),
    children: [
      s("/student/material", "موادي", "موادك وملفاتك", "book"),
      s("/student/summaries", "ملخصاتي", "ملخصاتك المحفوظة", "doc"),
      s("/student/ministry-library", "مكتبة الوزارة", "الكتب الرسمية", "landmark"),
    ],
  },
  {
    ...s("/student/bank", "التدريب والامتحانات", "بنك وكويز وجولة امتحان", "database"),
    children: [
      s("/student/bank", "بنك الأسئلة", "حلّ سؤال ورا سؤال", "database"),
      s("/student/quiz/new", "كويز جديد", "أسئلة في دقائق", "bolt"),
      s("/student/exam-round", "جولة امتحان", "على وقتك", "clipboard"),
      s("/student/ministry-practice", "تدريب الوزارة", "إجابة مكتوبة", "grad"),
    ],
  },
  {
    ...s("/student/mistakes", "تقدمي", "أخطاؤك ونتائجك", "target"),
    children: [
      s("/student/mistakes", "أخطائي", "راجع غلطاتك", "target"),
      s("/student/results", "درجاتك عند كل مدرس", "درجات معتمدة لكل مدرس", "bars"),
    ],
  },
  {
    ...s("/student/study-plan", "خطتي", "خطة ومراجعة ومعسكر", "calendar"),
    children: [
      s("/student/study-plan", "خطط المذاكرة", "لحد الامتحان", "calendar"),
      s("/student/review-week", "جدول المراجعة", "أسبوعك مقسّم", "clock"),
      s("/student/camp", "المعسكر", "خطة الامتحان", "flag"),
    ],
  },
  {
    ...s("/student/chat", "نظملي", "مساعدك الشخصي المتوصل بيك", "spark"),
    children: [s("/student/chat", "نظملي", "مساعدك الشخصي المتوصل بيك", "spark")],
  },
  {
    ...s("/student/notifications", "الإشعارات", "آخر التنبيهات", "bell"),
    children: [s("/student/notifications", "الإشعارات", "آخر التنبيهات", "bell")],
  },
  {
    ...s("/student/billing", "اشتراكي", "الباقة والتفعيل والمدفوعات", "crown"),
    children: [
      s("/student/billing", "اشتراكي والتفعيل", "الباقة والتفعيل", "crown"),
      s("/student/payments", "المدفوعات", "سجل مدفوعاتك", "wallet"),
    ],
  },
  {
    ...s("/student/profile", "حسابي", "ملفك وإعداداتك وصفك", "grad"),
    children: [
      s("/student/profile", "ملفي الدراسي", "بياناتك وصفك", "grad"),
      s("/student/settings", "الإعدادات", "المظهر والإتاحة والحساب", "gear"),
      s("/student/track", "صفك وشعبتك", "بيانات الصف المقفولة", "lock"),
    ],
  },
] as const;

/** الأقسام الرئيسية فقط للشريط الجانبي ودرج الموبايل. */
export const STUDENT_SECTIONS: readonly StudentSection[] = STUDENT_SECTION_GROUPS;

/** كل الروابط الفريدة للبحث السريع، من غير تكرار. */
export const STUDENT_ALL_SECTIONS: readonly StudentSection[] = Array.from(
  new Map(
    STUDENT_SECTION_GROUPS.flatMap((group) => group.children).map((section) => [section.href, section])
  ).values()
);

function matches(pathname: string, href: string): boolean {
  const base = href.split("#")[0]!;
  if (base === "/student/quiz/new") return pathname.startsWith("/student/quiz/");
  if (base === "/student/homework") return pathname === base || pathname.startsWith("/student/assessments/");
  if (base === "/student/summaries") return pathname.startsWith("/student/summaries");
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isSectionActive(pathname: string, href: string): boolean {
  if (matches(pathname, href)) return true;
  const group = STUDENT_SECTION_GROUPS.find((item) => item.href === href);
  return group ? group.children.some((child) => matches(pathname, child.href)) : false;
}

export function studentGroupForPath(pathname: string): StudentSectionGroup | null {
  return (
    STUDENT_SECTION_GROUPS.find((group) =>
      group.children.some((child) => matches(pathname, child.href))
    ) ?? null
  );
}

export default function StudentSections({
  variant = "bar",
  className,
}: {
  variant?: "bar";
  className?: string;
}) {
  const pathname = usePathname() ?? "";
  useEffect(() => {
    try { sessionStorage.setItem("student-nav", "1"); } catch { /* ignore */ }
  }, [pathname]);

  void variant;
  if (pathname === "/student/today" || pathname === "/student") return null;

  const group = studentGroupForPath(pathname);
  return (
    <div className={cn("back-bar student-clean-bar", className)}>
      <StudentBack />
      {group && group.children.length > 1 ? (
        <nav className="student-group-tabs nz-magic-spot" aria-label={`أقسام ${group.label}`}>
          {group.children.map((child) => {
            const active = matches(pathname, child.href);
            return (
              <Link
                key={child.href}
                href={child.href}
                aria-current={active ? "page" : undefined}
                className={active ? "on nz-magic-shine" : undefined}
              >
                <DemoIcon name={child.demoIcon} />
                {child.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
