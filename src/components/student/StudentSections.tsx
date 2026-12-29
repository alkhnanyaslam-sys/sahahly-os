"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import StudentBack from "@/components/student/StudentBack";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";

/**
 * أقسام الطالب الـ22 المعتمدة بترتيبها المعتمد، كل قسم بأيقونة الديمو
 * الحرفية. نفس التعريف بيغذّي الشريط
 * الجانبي الكحلي وشبكة اللوحة وتنقّل الموبايل، فمفيش نسختين بيختلفوا.
 * الترتيب ثابت حرفيًا في الشريط والشبكة والدرج، من غير إعادة تجميع.
 */
export interface StudentSection {
  href: string;
  label: string;
  hint: string;
  /** أيقونة الديمو الحرفية من STUDENT_NAV. */
  demoIcon: DemoIconName;
}

export const STUDENT_SECTIONS: readonly StudentSection[] = [
  { href: "/student/today", label: "النهاردة", hint: "خطتك وأخطاؤك", demoIcon: "home" },
  { href: "/student/lessons", label: "دروسي", hint: "مواعيد دروسك", demoIcon: "play" },
  { href: "/student/material", label: "موادي", hint: "موادك وملفاتك", demoIcon: "book" },
  { href: "/student/video", label: "محاضرات الفيديو", hint: "محاضرات مجموعتك", demoIcon: "play" },
  { href: "/student/bank", label: "بنك الأسئلة", hint: "حلّ سؤال ورا سؤال", demoIcon: "database" },
  { href: "/student/quiz/new", label: "كويز جديد", hint: "أسئلة في دقائق", demoIcon: "bolt" },
  { href: "/student/exam-round", label: "جولة امتحان", hint: "على وقتك", demoIcon: "clipboard" },
  { href: "/student/ministry-practice", label: "تدريب على أسئلة الوزارة", hint: "إجابة مكتوبة", demoIcon: "grad" },
  { href: "/student/ministry-library", label: "مكتبة الوزارة", hint: "الكتب الرسمية", demoIcon: "landmark" },
  { href: "/student/mistakes", label: "أخطائي", hint: "راجع غلطاتك", demoIcon: "target" },
  { href: "/student/results", label: "سجل النتائج", hint: "نتائجك اللي فاتت", demoIcon: "bars" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", demoIcon: "doc" },
  { href: "/student/homework", label: "واجبات المدرس", hint: "تكليفات مدرسك", demoIcon: "pen" },
  { href: "/student/join-teacher", label: "الانضمام لمدرس", hint: "برابط أو كود الدعوة", demoIcon: "users" },
  { href: "/student/chat", label: "مساعد المذاكرة", hint: "اسأل من بنك الأسئلة", demoIcon: "spark" },
  { href: "/student/study-plan", label: "خطط المذاكرة", hint: "لحد الامتحان", demoIcon: "calendar" },
  { href: "/student/review-week", label: "جدول المراجعة", hint: "أسبوعك مقسّم", demoIcon: "clock" },
  { href: "/student/camp", label: "المعسكر", hint: "خطة الامتحان", demoIcon: "flag" },
  { href: "/student/notifications", label: "الإشعارات", hint: "آخر التنبيهات", demoIcon: "bell" },
  { href: "/student/payments", label: "المدفوعات", hint: "اشتراك الشهر", demoIcon: "wallet" },
  { href: "/student/billing", label: "اشتراكي والتفعيل", hint: "الباقة والتفعيل", demoIcon: "crown" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بياناتك وصفك", demoIcon: "grad" },
  { href: "/student/settings", label: "الإعدادات", hint: "المظهر والإتاحة والحساب", demoIcon: "gear" },
] as const;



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
  variant = "bar",
  className,
}: {
  variant?: "bar";
  className?: string;
}) {
  const pathname = usePathname() ?? "";
  // علامة إن الطالب اتنقل جوه المنصة، عشان زر الرجوع يرجع خطوة حقيقية
  // بدل ما يطلع بره لو دخل من رابط مباشر.
  useEffect(() => {
    try { sessionStorage.setItem("student-nav", "1"); } catch { /* ignore */ }
  }, [pathname]);

  void variant;
  // head()/secBank الديمو: «رجوع للرئيسية» في كل قسم ما عدا النهاردة
  // (البنك له رجوعه فوق الفتات زي الديمو حرفيًا).
  if (pathname === "/student/today" || pathname === "/student") return null;
  return (
    <div className={cn("back-bar", className)}>
      <StudentBack />
    </div>
  );
}
