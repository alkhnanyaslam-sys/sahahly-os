"use client";

import "@/components/magic/magic.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { teacherGroupForPath } from "@/components/dashboard/teacherSections";

/** تبويبات القسم الرئيسي الحالي — Magic UI هادئ بهوية نظملي. */
export default function TeacherSectionTabs({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const group = teacherGroupForPath(pathname);
  const tabs = (group?.tabs ?? []).filter((tab) => permissions.includes(tab.permission));
  if (!group || tabs.length < 2) return null;
  return (
    <nav aria-label={`أقسام ${group.label}`} className="nz-magic-spot mb-5 flex gap-2 overflow-x-auto rounded-[18px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-2">
      {tabs.map((tab) => {
        const base = tab.href.split("#")[0]!;
        const active = pathname === base || pathname.startsWith(`${base}/`);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[13px] px-4 text-sm font-extrabold transition ${active ? "nz-magic-shine bg-[linear-gradient(120deg,#1457e6,#0bb39a)] text-white shadow-[0_10px_24px_-12px_rgba(20,87,230,.8)]" : "text-[light-dark(#334155,#c3d2ea)] hover:bg-[light-dark(#edf3ff,#1b2947)]"}`}>
            <DemoIcon name={tab.icon} size={16} aria-hidden="true" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
