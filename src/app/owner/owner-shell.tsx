"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  ChevronLeft,
  Bell,
  BookOpen,
  ClipboardList,
  Cog,
  Crown,
  DatabaseBackup,
  FileQuestion,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Network,
  ReceiptText,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Megaphone,
  Repeat,
  Eye,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import { formatNumber } from "@/lib/utils";

/**
 * هيكل مركز تحكم المالك: Sidebar بمجموعات قابلة للطي (درج على الموبايل)،
 * Top Nav فيه مسار الصفحة وبحث شامل Ctrl+K وإشعارات وثيم و{roleLabel ?? "حساب المالك"}.
 * صفحة الدخول من غير Sidebar ولا بحث.
 */

type NavItem = { href: string; label: string; icon: LucideIcon; scope: string };

/**
 * أقسام المالك الـ19 بترتيب وأسماء الديمو المعتمد حرفيًا.
 * الصفحات الأصلية الزائدة (تحليلات/مستخدمون/مواد/حسابات/نتائج/مدفوعات/أمان)
 * باقية بروابطها وتُفتح من تبويبات داخل قسمها المدمج — لا وظيفة محذوفة.
 */
const NAV_ITEMS: NavItem[] = [
  { href: "/owner", label: "نظرة عامة", icon: LayoutDashboard, scope: "dashboard.view" },
  { href: "/owner/notifications?view=notifications", label: "إشعارات الطلاب والمدرسين", icon: Bell, scope: "notifications.manage" },
  { href: "/owner/notifications?view=announcements", label: "إعلانات المنصة", icon: Megaphone, scope: "notifications.manage" },
  { href: "/owner/students", label: "الطلاب", icon: GraduationCap, scope: "users.view" },
  { href: "/owner/teachers", label: "المدرسون", icon: UserCheck, scope: "users.view" },
  { href: "/owner/questions", label: "بنك الأسئلة", icon: FileQuestion, scope: "content.view" },
  { href: "/owner/books", label: "الكتب والمصادر", icon: BookOpen, scope: "books.view" },
  { href: "/owner/curriculum", label: "المناهج والأنظمة", icon: Network, scope: "subjects.manage" },
  { href: "/owner/quizzes", label: "الاختبارات والنتائج", icon: ClipboardList, scope: "quizzes.view" },
  { href: "/owner/subscriptions", label: "الاشتراكات والباقات", icon: BadgeCheck, scope: "subscriptions.manage" },
  { href: "/owner/billing", label: "المدفوعات وتفعيل واتساب", icon: ReceiptText, scope: "payments.manage" },
  { href: "/owner/growth", label: "النمو والبرومو والعمولات", icon: Sparkles, scope: "payments.view" },
  { href: "/owner/quality", label: "الجودة", icon: ListChecks, scope: "content.review" },
  { href: "/owner/ingestion", label: "الاستيراد AI", icon: FileUp, scope: "ingestion.manage" },
  { href: "/owner/jobs", label: "المهام والعمليات", icon: Cog, scope: "jobs.view" },
  { href: "/owner/backup", label: "النسخ الاحتياطي", icon: DatabaseBackup, scope: "backup.manage" },
  { href: "/owner/roles", label: "الأدوار والصلاحيات", icon: ShieldCheck, scope: "roles.manage" },
  { href: "/owner/settings", label: "الإعدادات", icon: Settings, scope: "settings.view" },
  { href: "/owner/audit", label: "سجل النشاط والأمان", icon: ScrollText, scope: "audit.view" },
];


function isActive(pathname: string, href: string, view?: string | null): boolean {
  const [path, query] = href.split("?");
  if (path === "/owner") return pathname === "/owner";
  if (!(pathname === path || pathname.startsWith(`${path}/`))) return false;
  if (query) return view === new URLSearchParams(query).get("view");
  return true;
}


/* ------------------------------------------------------------------ */
/* البحث الشامل Ctrl+K                                                  */
/* ------------------------------------------------------------------ */

type SearchItem = { id: string; title: string; subtitle?: string; href: string };
type SearchGroup = { key: string; label: string; items: SearchItem[] };

function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [highlight, setHighlight] = useState(0);

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setGroups([]);
      setState("idle");
      setHighlight(0);
      // التركيز بعد رسم النافذة.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setGroups([]);
      setState("idle");
      return;
    }
    setState("loading");
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/owner/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("search failed");
        const data = (await response.json()) as { groups?: SearchGroup[] };
        setGroups(data.groups ?? []);
        setHighlight(0);
        setState("idle");
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return;
        setGroups([]);
        setState("error");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const go = useCallback(
    (item: SearchItem) => {
      onClose();
      router.push(item.href);
    },
    [onClose, router]
  );

  if (!open) return null;

  let flatIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-navy/60 p-4 pt-[10vh]"
      role="dialog"
      aria-modal="true"
      aria-label="البحث الشامل"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-xl overflow-hidden p-0 shadow-raised"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onClose();
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setHighlight((value) => Math.min(flat.length - 1, value + 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setHighlight((value) => Math.max(0, value - 1));
              }
              if (event.key === "Enter" && flat[highlight]) go(flat[highlight]);
            }}
            placeholder="ابحث عن مستخدم، سؤال، كتاب، مادة، اختبار…"
            className="search h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
            aria-label="بحث شامل"
          />
          <button type="button" onClick={onClose} className="btn btn-ghost shrink-0 px-2" aria-label="إغلاق البحث">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-muted">
              اكتب حرفين على الأقل للبحث في المستخدمين والأسئلة والكتب والمواد والاختبارات.
            </p>
          ) : state === "loading" ? (
            <div className="space-y-2 p-2" aria-label="جارٍ البحث">
              <div className="skeleton h-10 w-full" />
              <div className="skeleton h-10 w-full" />
              <div className="skeleton h-10 w-2/3" />
            </div>
          ) : state === "error" ? (
            <p role="alert" className="alert alert-error m-2">تعذّر تنفيذ البحث دلوقتي. جرّب تاني بعد شوية.</p>
          ) : flat.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-muted">
              مفيش نتائج مطابقة لـ «{query.trim()}».
            </p>
          ) : (
            groups.map((group) => (
              <section key={group.key} className="mb-2">
                <h3 className="px-3 pb-1 pt-2 text-xs font-extrabold text-ink-muted">{group.label}</h3>
                <ul>
                  {group.items.map((item) => {
                    flatIndex += 1;
                    const index = flatIndex;
                    return (
                      <li key={`${group.key}-${item.id}`}>
                        <button
                          type="button"
                          onMouseEnter={() => setHighlight(index)}
                          onClick={() => go(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors ${
                            index === highlight ? "bg-brand-soft text-ink dark:bg-blue-950" : "text-ink-soft"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-bold">{item.title}</span>
                            {item.subtitle ? (
                              <span className="block truncate text-xs text-ink-muted">{item.subtitle}</span>
                            ) : null}
                          </span>
                          <ChevronLeft size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
        <p className="border-t border-line px-4 py-2 text-xs text-ink-muted">
          الأسهم للتنقل، Enter للفتح، Esc للإغلاق.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* الشل — نقل حرفي من renderOwner في الديمو v10                        */
/* ------------------------------------------------------------------ */

export function OwnerShell({
  children,
  scopes = [],
  roleLabel,
}: {
  children: React.ReactNode;
  scopes?: string[];
  roleLabel?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const isLoginPage = pathname === "/owner/login";
  const [view, setView] = useState<string | null>(null);
  useEffect(() => {
    setView(new URLSearchParams(window.location.search).get("view"));
  }, [pathname]);

  useEffect(() => {
    if (isLoginPage) return;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoginPage]);

  useEffect(() => {
    if (isLoginPage) return;
    let cancelled = false;
    fetch("/api/owner/notifications")
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as { pending?: number };
        if (!cancelled && typeof data.pending === "number") setPendingCount(data.pending);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isLoginPage]);

  async function signOut() {
    setIsSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/owner/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error("Sign out failed");
      router.replace("/"); // خروج المالك يرجع للاندنج كما في الديمو
      router.refresh();
    } catch {
      setSignOutError("مقدرناش ننهي الجلسة. جرّب تاني.");
      setIsSigningOut(false);
    }
  }

  if (isLoginPage) {
    return (
      <div dir="rtl" className="nz-owner min-h-screen text-ink">
        {children}
      </div>
    );
  }

  const items = NAV_ITEMS.filter((item) => scopes.includes(item.scope));
  const sidebar = (
    <aside className="nz-oside w-full shrink-0 lg:w-[262px]">
      <Link href="/owner" className="nz-logo-lock" aria-label="مركز تحكم المالك">
        <BrandMark className="h-[38px] w-[38px] shrink-0" />
        <span className="lt">
          <b>نظملي</b>
          <span dir="ltr" lang="en">NAZEMLY</span>
        </span>
      </Link>
      <span className="nz-role-tag">
        <Crown size={14} aria-hidden="true" /> لوحة تحكم المالك — Owner
      </span>
      <nav className="nz-onav" aria-label="أقسام المالك">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href, view);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={active ? "on" : undefined}>
              <span className="nic">
                <Icon size={19} aria-hidden="true" />
              </span>
              {label}
              {href.startsWith("/owner/notifications?view=notifications") && pendingCount !== null && pendingCount > 0 ? (
                <span className="badge ms-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#ef5d7a] px-1 text-[11px] font-bold text-white">
                  {formatNumber(pendingCount)}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="nz-side-user">
        <span className="avatar" aria-hidden="true">إ</span>
        <div className="min-w-0">
          <b className="truncate">{roleLabel ?? "حساب المالك"}</b>
          <span dir="ltr">Owner</span>
        </div>
      </div>
      <button type="button" onClick={signOut} disabled={isSigningOut} className="nz-nav-item mt-4 disabled:opacity-60">
        <span className="nic">
          <LogOut size={19} aria-hidden="true" />
        </span>
        {isSigningOut ? "بيخرج…" : "تسجيل خروج المالك"}
      </button>
      {signOutError ? (
        <p role="alert" className="mt-2 rounded-[10px] bg-[#ef5d7a]/15 px-3 py-2 text-xs font-bold text-[#ffd7de]">
          {signOutError}
        </p>
      ) : null}
    </aside>
  );

  return (
    <div dir="rtl" className="nz-owner min-h-screen text-ink">
      <div className="flex min-h-screen flex-col lg:flex-row">
        {sidebar}
        <main className="nz-omain min-w-0 flex-1">
          <div className="nz-app-top no-print">
            <span className="nz-top-chip">
              <Crown size={22} aria-hidden="true" />
              <span>
                <b dir="ltr" lang="en">Owner Control Center</b>
                <span>تحكم كامل في المنصة</span>
              </span>
            </span>
            <button type="button" onClick={() => setSearchOpen(true)} className="nz-top-search" aria-label="فتح البحث الشامل">
              <Search size={18} aria-hidden="true" className="shrink-0" />
              ابحث عن قسم أو طالب أو مدرس…
              <kbd dir="ltr">Ctrl + K</kbd>
            </button>
            <Link href="/owner/notifications?view=notifications" className="btn btn-teal min-h-0 px-4 py-2 text-[0.9rem]">
              <Bell size={16} aria-hidden="true" />
              إشعار للطلاب والمدرسين
            </Link>
            <Link
              href="/owner/notifications?view=announcements"
              className="btn min-h-0 bg-[#f2a93b] px-4 py-2 text-[0.9rem] text-[#5c3d05] shadow-[0_8px_18px_-8px_rgba(242,169,59,.65)]"
            >
              <Sparkles size={16} aria-hidden="true" />
              إعلان
            </Link>
            <ThemeToggle hideLabel className="nz-icon-btn border-transparent bg-transparent px-0" />
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-label="المعاينة وتبديل الحساب"
                className="nz-icon-btn"
              >
                <Eye size={20} aria-hidden="true" />
              </button>
              {accountOpen ? (
                <div role="menu" className="dropdown end-0 top-full z-50 mt-2" onMouseLeave={() => setAccountOpen(false)}>
                  <p className="px-3 py-2 text-xs font-extrabold text-ink-muted">المعاينة وتبديل الحساب</p>
                  <Link role="menuitem" href="/student" className="dropdown-item" onClick={() => { try { window.localStorage.setItem("nz_owner_preview", "1"); } catch {} }}>
                    <Eye size={16} aria-hidden="true" /> معاينة كطالب
                  </Link>
                  <Link role="menuitem" href="/dashboard" className="dropdown-item" onClick={() => { try { window.localStorage.setItem("nz_owner_preview", "1"); } catch {} }}>
                    <Eye size={16} aria-hidden="true" /> معاينة كمدرس
                  </Link>
                  <Link role="menuitem" href="/login" className="dropdown-item">
                    <Repeat size={16} aria-hidden="true" /> تبديل الحساب
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
          {children}
        </main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
