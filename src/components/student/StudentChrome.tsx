"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Bell, MessageCircle, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { STUDENT_SECTIONS } from "@/components/student/StudentSections";
import BrandMark from "@/components/BrandMark";

/**
 * إطار صفحات الطالب المسجّل: شريط جانبي كحلي (#0B1F3A) على الشاشات
 * الكبيرة فيه الأقسام الـ13 وملفه وإشعاراته، وزر مساعد عائم على كل
 * الشاشات يفتح مساعد المذاكرة. صفحات الدخول/التسجيل/الرد بلا إطار.
 * على الموبايل والتابلت التنقّل بيبقى شبكة الأقسام وزر الرجوع زي ما هو،
 * والزر العائم بس هو اللي بيظهر.
 */
export default function StudentChrome({
  fullName,
  email,
  googlePending,
  children,
}: {
  fullName: string;
  email: string | null;
  /** دخول Google لسه ما أكّدش كود البريد: يرجع لخطوة الكود قبل أي قسم. */
  googlePending: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const isAuthPage =
    pathname.startsWith("/student/login") ||
    pathname.startsWith("/student/signup") ||
    pathname.startsWith("/student/auth");

  useEffect(() => {
    if (googlePending && !isAuthPage) {
      router.replace("/student/auth/callback?verify=1");
    }
  }, [googlePending, isAuthPage, router]);

  if (isAuthPage) return <>{children}</>;

  const showFab = pathname !== "/student/chat" && !pathname.startsWith("/student/quiz/");

  return (
    <div className="lg:ps-64">
      <aside
        aria-label="أقسام نظملي"
        className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col bg-[#0B1F3A] text-white lg:flex"
      >
        <Link href="/student" className="flex items-center gap-3 px-5 pb-4 pt-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-control bg-white/10">
            <BrandMark className="h-[20px] w-[20px]" />
          </span>
          <span className="min-w-0">
            <span className="block text-lg font-extrabold leading-6">نظملي</span>
            <span className="block truncate text-caption leading-5 text-white/70">
              أهلًا يا {fullName.split(" ")[0]}
            </span>
          </span>
        </Link>

        <nav aria-label="أقسامك" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <ul className="space-y-1">
            {STUDENT_SECTIONS.map((section) => {
              const base = section.href.split("#")[0]!;
              const active =
                !section.href.includes("#") &&
                (pathname === base || pathname.startsWith(`${base}/`));
              return (
                <li key={section.href}>
                  <Link
                    href={section.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center rounded-control px-3 text-sm font-bold transition-colors",
                      active
                        ? "bg-white text-[#0B1F3A]"
                        : "text-white/85 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {section.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-1 border-t border-white/15 px-3 py-3">
          <Link
            href="/student/notifications"
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-bold transition-colors",
              pathname.startsWith("/student/notifications")
                ? "bg-white text-[#0B1F3A]"
                : "text-white/85 hover:bg-white/10 hover:text-white"
            )}
          >
            <Bell size={16} aria-hidden="true" />
            الإشعارات
          </Link>
          <Link
            href="/student/profile"
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-bold transition-colors",
              pathname.startsWith("/student/profile") || pathname.startsWith("/student/track")
                ? "bg-white text-[#0B1F3A]"
                : "text-white/85 hover:bg-white/10 hover:text-white"
            )}
          >
            <UserRound size={16} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block leading-5">ملفي الدراسي</span>
              {email ? (
                <span dir="ltr" className="block truncate text-left text-caption font-medium leading-4 opacity-70">
                  {email}
                </span>
              ) : null}
            </span>
          </Link>
        </div>
      </aside>

      {children}

      {showFab ? (
        <Link
          href="/student/chat"
          aria-label="افتح مساعد المذاكرة"
          className="fixed bottom-5 end-5 z-40 flex min-h-12 items-center gap-2 rounded-full bg-[#0B1F3A] px-4 text-sm font-extrabold text-white shadow-lg transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <MessageCircle size={20} aria-hidden="true" />
          <span className="hidden sm:inline">مساعد المذاكرة</span>
        </Link>
      ) : null}
    </div>
  );
}
