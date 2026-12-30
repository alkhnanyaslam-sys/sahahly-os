import type { DemoIconName } from "@/components/dashboard/DemoIcon";

export interface SidebarItem {
  href: string;
  label: string;
  icon: DemoIconName;
  exact?: boolean;
  permission: string;
  tabs?: SidebarItem[];
  aliases?: string[];
}

/**
 * تنقّل المدرس بعد التنضيف: ١٠ أقسام رئيسية بس.
 * التصحيح اليدوي وإدخال الأسئلة ما بقوش أقسام مستقلة مكررة:
 * مراجعة الأوراق تبويب جوه التقييمات، وسؤال خاص تبويب جوه بنك الأسئلة.
 * الروابط القديمة شغالة وبتظلّل قسمها الرئيسي.
 */
export const TEACHER_GROUPS: SidebarItem[] = [
  { href: "/dashboard", label: "الرئيسية", icon: "home", exact: true, permission: "dashboard.view" },
  {
    href: "/dashboard/students", label: "طلابي ومجموعاتي", icon: "users", permission: "students.manage",
    aliases: ["/dashboard/join-requests", "/dashboard/groups"],
    tabs: [
      { href: "/dashboard/students", label: "الطلاب", icon: "users", permission: "students.manage" },
      { href: "/dashboard/groups", label: "المجموعات", icon: "layers", permission: "students.manage" },
      { href: "/dashboard/join-requests", label: "طلبات الانضمام", icon: "mail", permission: "students.manage" },
    ],
  },
  { href: "/dashboard/attendance", label: "الحضور", icon: "calendar", permission: "attendance.scan" },
  {
    href: "/dashboard/assessments", label: "التقييمات والنتائج", icon: "clipboard", permission: "assessments.manage",
    aliases: ["/dashboard/grading"],
    tabs: [
      { href: "/dashboard/assessments", label: "الواجبات والكويزات والامتحانات", icon: "clipboard", permission: "assessments.manage" },
      { href: "/dashboard/grading", label: "مراجعة الأوراق", icon: "pen", permission: "grading.review" },
    ],
  },
  {
    href: "/dashboard/bank-paper", label: "بنك الأسئلة", icon: "doc", permission: "exam_generator.use",
    aliases: ["/dashboard/bank-entry", "/dashboard/exam-generator"],
    tabs: [
      { href: "/dashboard/bank-paper", label: "اعمل ورقة أسئلة", icon: "doc", permission: "exam_generator.use" },
      { href: "/dashboard/exam-generator", label: "مولّد الامتحانات", icon: "spark", permission: "exam_generator.use" },
      { href: "/dashboard/bank-entry", label: "سؤال خاص من عندي", icon: "pen", permission: "exam_generator.use" },
    ],
  },
  { href: "/dashboard/video", label: "محاضرات الفيديو", icon: "play", permission: "dashboard.view" },
  { href: "/dashboard/summaries", label: "مولد الملخصات", icon: "spark", permission: "summaries.use" },
  {
    href: "/dashboard/reports", label: "التقارير والتحليل", icon: "bars", permission: "analytics.view",
    aliases: ["/dashboard/analytics"],
    tabs: [
      { href: "/dashboard/reports", label: "تقارير الطلاب", icon: "bars", permission: "analytics.view" },
      { href: "/dashboard/analytics", label: "تحليل نقاط الضعف", icon: "target", permission: "analytics.view" },
    ],
  },
  {
    href: "/dashboard/payments", label: "المدفوعات والاشتراك", icon: "wallet", permission: "payments.manage",
    aliases: ["/dashboard/billing", "/dashboard/growth"],
    tabs: [
      { href: "/dashboard/payments", label: "مدفوعات الطلاب", icon: "wallet", permission: "payments.manage" },
      { href: "/dashboard/billing", label: "فواتير الاشتراك", icon: "doc", permission: "billing.manage" },
      { href: "/dashboard/growth", label: "النمو", icon: "chart", permission: "billing.manage" },
      { href: "/dashboard/settings#promo", label: "البرومو والعمولات", icon: "spark", permission: "billing.manage" },
    ],
  },
  { href: "/dashboard/settings", label: "الإعدادات", icon: "gear", permission: "dashboard.view" },
];

/** كل الروابط الفريدة للبحث السريع، من غير تكرار. */
export const SIDEBAR_ITEMS: SidebarItem[] = (() => {
  const seen = new Set<string>();
  const out: SidebarItem[] = [];
  for (const group of TEACHER_GROUPS) {
    for (const item of group.tabs?.length ? group.tabs : [group]) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      out.push(item);
    }
  }
  return out;
})();

export function teacherGroupForPath(pathname: string): SidebarItem | null {
  return (
    TEACHER_GROUPS.find((group) => {
      if (group.exact) return pathname === group.href;
      const paths = [group.href, ...(group.aliases ?? []), ...(group.tabs ?? []).map((t) => t.href.split("#")[0]!)];
      return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
    }) ?? null
  );
}
