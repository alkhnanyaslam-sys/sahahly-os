import type { DemoIconName } from "@/components/dashboard/DemoIcon";

export interface SidebarItem {
  href: string;
  label: string;
  /** أيقونة الديمو حرفيًا (TEACHER_NAV) بدل Lucide. */
  icon: DemoIconName;
  exact?: boolean;
  permission: string;
}

/**
 * أقسام المدرس الـ16 بترتيب ومسميات وأيقونات الديمو المعتمد حرفيًا
 * (TEACHER_NAV). الإشعارات من جرس الهيدر، ومولّد الامتحانات الموازية
 * من التقييمات. رابط «البرومو والعمولات» (سجل التعديلات) مرساة مباشرة
 * لقسم البرومو جوه الإعدادات الشخصية ولصاحب الحساب بس.
 */
export const SIDEBAR_ITEMS: SidebarItem[] = [
  { href: "/dashboard", label: "الرئيسية", icon: "home", exact: true, permission: "dashboard.view" },
  { href: "/dashboard/students", label: "الطلاب", icon: "users", permission: "students.manage" },
  { href: "/dashboard/join-requests", label: "طلبات الانضمام", icon: "mail", permission: "students.manage" },
  { href: "/dashboard/groups", label: "المجموعات", icon: "layers", permission: "students.manage" },
  { href: "/dashboard/attendance", label: "الحضور", icon: "calendar", permission: "attendance.scan" },
  { href: "/dashboard/assessments", label: "التقييمات", icon: "clipboard", permission: "assessments.manage" },
  { href: "/dashboard/bank-paper", label: "اعمل ورقة أسئلة", icon: "doc", permission: "exam_generator.use" },
  { href: "/dashboard/bank-entry", label: "إدخال أسئلة يدوي", icon: "pen", permission: "exam_generator.use" },
  { href: "/dashboard/grading", label: "التصحيح اليدوي", icon: "pen", permission: "grading.review" },
  { href: "/dashboard/video", label: "محاضرات الفيديو", icon: "play", permission: "dashboard.view" },
  { href: "/dashboard/analytics", label: "تحليل نقاط الضعف", icon: "target", permission: "analytics.view" },
  { href: "/dashboard/summaries", label: "مولد الملخصات", icon: "spark", permission: "summaries.use" },
  { href: "/dashboard/reports", label: "التقارير", icon: "bars", permission: "analytics.view" },
  { href: "/dashboard/payments", label: "المدفوعات والإيصالات", icon: "wallet", permission: "payments.manage" },
  { href: "/dashboard/billing", label: "فواتير الاشتراك", icon: "doc", permission: "billing.manage" },
  { href: "/dashboard/growth", label: "النمو", icon: "chart", permission: "billing.manage" },
  { href: "/dashboard/settings#promo", label: "البرومو والعمولات", icon: "spark", permission: "billing.manage" },
  { href: "/dashboard/settings", label: "الإعدادات", icon: "gear", permission: "dashboard.view" },
];
