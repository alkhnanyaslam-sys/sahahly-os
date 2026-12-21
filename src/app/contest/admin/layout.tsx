import Link from "next/link";
import { redirect } from "next/navigation";
import { getContestStaff } from "@/lib/contest/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "إدارة المسابقة", robots: { index: false, follow: false } };

const NAV = [
  { href: "/contest/admin/participants", label: "المشاركون" },
  { href: "/contest/admin/uploads", label: "مراجعة المحتوى" },
  { href: "/contest/leaderboard", label: "المتصدرون" },
];

export default async function ContestAdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const staff = await getContestStaff();
  if (!staff) redirect("/contest");

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1.5" aria-label="إدارة المسابقة">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-sky-50 hover:text-sky-700"
          >
            {item.label}
          </Link>
        ))}
        <span className="ms-auto self-center px-2 text-xs text-slate-400">
          {staff.isPlatformAdmin ? "مالك المنصة" : staff.roles.join(" · ")}
        </span>
      </nav>
      {children}
    </div>
  );
}
