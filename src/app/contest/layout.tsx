import type { Metadata } from "next";
import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import { getContestContext } from "@/lib/contest/auth";

export const metadata: Metadata = {
  title: {
    default: "مسابقة نظملي",
    template: "%s | مسابقة نظملي",
  },
  description:
    "ارفع مذكراتك وملخصاتك وأسئلتك، واكسب نقاطًا على المحتوى الجديد المفيد بعد المراجعة. مسابقة طلاب الثانوية العامة داخل سناترهم.",
};

const NAV = [
  { href: "/contest", label: "المسابقة" },
  { href: "/contest/leaderboard", label: "المتصدرون" },
  { href: "/contest/rules", label: "القواعد" },
  { href: "/contest/my-submissions", label: "ملفاتي" },
];

export default async function ContestLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const context = await getContestContext();

  return (
    <div className="min-h-screen text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/contest" className="flex min-h-11 items-center gap-2 text-sky-700">
            <BrandMark className="h-7 w-7" />
            <span className="text-sm font-extrabold tracking-tight sm:text-base">مسابقة نظملي</span>
          </Link>
          <nav className="ms-auto hidden items-center gap-1 sm:flex" aria-label="أقسام المسابقة">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2 sm:ms-0">
            {context?.participant ? (
              <Link
                href="/contest/upload"
                className="btn-primary"
              >
                ارفع ملف
              </Link>
            ) : (
              <Link
                href={context ? "/contest/register" : "/contest/login"}
                className="btn-primary"
              >
                {context ? "كمّل بياناتك" : "دخول"}
              </Link>
            )}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 sm:hidden" aria-label="أقسام المسابقة">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="nav-link shrink-0 whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-24 pt-8 sm:px-6">{children}</main>
      <footer className="border-t border-line bg-surface py-6 text-center text-xs text-ink-muted">
        مسابقة نظملي · المحتوى المرفوع ملك صاحبه، ولا يُنشر لغيره بلا موافقة.
      </footer>
    </div>
  );
}
