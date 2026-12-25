import {
  BadgePercent,
  BarChart3,
  BookOpenText,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileText,
  LayoutDashboard,
  PenLine,
  QrCode,
  ReceiptText,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface SidebarItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** يطابق المسار بالضبط فقط (للصفحة الرئيسية للوحة التحكم). */
  exact?: boolean;
  /** اسم الصلاحية المطلوبة؛ تُمرَّر قائمة الصلاحيات المسموحة من الخادم. */
  permission: string;
}

/**
 * أقسام المدرس الـ16 بترتيب ومسميات الديمو المعتمد حرفيًا (TEACHER_NAV).
 * الإشعارات تُفتح من جرس الهيدر، ومولّد الامتحانات الموازية من التقييمات،
 * فلا قسم زائد ولا وظيفة ميتة. رابط «البرومو والعمولات» (سجل التعديلات)
 * مرساة مباشرة لقسم البرومو جوه الإعدادات الشخصية وبيظهر لصاحب الحساب
 * بس بصلاحية billing.manage. المساعد يرى ما تسمح به صلاحياته فقط.
 */
export const SIDEBAR_ITEMS: SidebarItem[] = [
  { href: "/dashboard", label: "الرئيسية", icon: LayoutDashboard, exact: true, permission: "dashboard.view" },
  { href: "/dashboard/students", label: "الطلاب", icon: Users, permission: "students.manage" },
  { href: "/dashboard/join-requests", label: "طلبات الانضمام", icon: UserPlus, permission: "students.manage" },
  { href: "/dashboard/groups", label: "المجموعات", icon: UsersRound, permission: "students.manage" },
  { href: "/dashboard/attendance", label: "الحضور", icon: QrCode, permission: "attendance.scan" },
  { href: "/dashboard/assessments", label: "التقييمات", icon: ClipboardList, permission: "assessments.manage" },
  { href: "/dashboard/bank-paper", label: "اعمل ورقة أسئلة", icon: FileText, permission: "exam_generator.use" },
  { href: "/dashboard/bank-entry", label: "إدخال أسئلة يدوي", icon: PenLine, permission: "exam_generator.use" },
  { href: "/dashboard/grading", label: "التصحيح اليدوي", icon: ClipboardCheck, permission: "grading.review" },
  { href: "/dashboard/analytics", label: "تحليل نقاط الضعف", icon: BarChart3, permission: "analytics.view" },
  { href: "/dashboard/summaries", label: "مولد الملخصات", icon: BookOpenText, permission: "summaries.use" },
  { href: "/dashboard/reports", label: "التقارير", icon: FileCheck2, permission: "analytics.view" },
  { href: "/dashboard/payments", label: "المدفوعات والإيصالات", icon: Wallet, permission: "payments.manage" },
  { href: "/dashboard/billing", label: "فواتير الاشتراك", icon: ReceiptText, permission: "billing.manage" },
  { href: "/dashboard/growth", label: "النمو", icon: TrendingUp, permission: "billing.manage" },
  { href: "/dashboard/settings#promo", label: "البرومو والعمولات", icon: BadgePercent, permission: "billing.manage" },
  { href: "/dashboard/settings", label: "الإعدادات", icon: Settings, permission: "dashboard.view" },
];

