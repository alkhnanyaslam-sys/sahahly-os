"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bell,
  BookOpen,
  ChevronLeft,
  ClipboardList,
  Cog,
  DatabaseBackup,
  FileQuestion,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  ReceiptText,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Megaphone,
  Repeat,
  Eye,
  ChevronDown,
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
type NavGroup = { title: string; items: NavItem[] };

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

const NAV_GROUPS: NavGroup[] = [{ title: "أقسام المالك", items: NAV_ITEMS }];

const ALL_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

function isActive(pathname: string, href: string): boolean {
  const path = href.split("?")[0];
  return path === "/owner" ? pathname === "/owner" : pathname === path || pathname.startsWith(`${path}/`);
}

function currentItem(pathname: string): NavItem | undefined {
  // أطول مسار مطابق عشان /owner/questions/new تفضل تحت «بنك الأسئلة».
  return [...ALL_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => isActive(pathname, item.href));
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
/* الشل                                                                 */
/* ------------------------------------------------------------------ */

export function OwnerShell({
  children,
  scopes = [],
  roleLabel,
}: {
  children: React.ReactNode;
  /** نطاقات الدور الحالي — لإخفاء ما لا يخصه من التنقّل بس؛ الفرض خادمي. */
  scopes?: string[];
  roleLabel?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const isLoginPage = pathname === "/owner/login";
  const active = currentItem(pathname);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem("owner-sidebar-collapsed") === "1");
    } catch {
      // التخزين المحلي اختياري.
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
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

  // عدّاد حقيقي لما ينتظر المالك (تذاكر مفتوحة + إعلانات منشورة سارية).
  // لو فشل الطلب مفيش رقم بيظهر — مفيش أرقام شكلية.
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

  function toggleCollapsed() {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem("owner-sidebar-collapsed", value ? "0" : "1");
      } catch {
        // تجاهل.
      }
      return !value;
    });
  }

  async function signOut() {
    setIsSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/owner/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error("Sign out failed");
      router.replace("/"); // خروج المالك المنفصل يرجع للاندنج كما في الديمو
      router.refresh();
    } catch {
      setSignOutError("مقدرناش ننهي الجلسة. جرّب تاني.");
      setIsSigningOut(false);
    }
  }

  if (isLoginPage) {
    return (
      <div dir="rtl" className="min-h-screen text-ink">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-control bg-navy">
                <BrandMark className="h-6 w-6" />
              </span>
              <span>
                <span className="block text-base font-extrabold tracking-tight">نظملي</span>
                <span className="block text-xs font-semibold text-ink-muted">مركز تحكم المالك</span>
              </span>
            </span>
            <span className="badge badge-quiet">وصول خاص ومؤمّن</span>
          </div>
        </header>
        {children}
      </div>
    );
  }

  const sidebar = (
    <nav aria-label="التنقل في مركز تحكم المالك" className="flex h-full flex-col">
      <div className={`flex items-center gap-3 px-4 py-4 ${collapsed ? "lg:justify-center lg:px-2" : ""}`}>
        <Link href="/owner" className="flex min-w-0 items-center gap-3" aria-label="مركز تحكم المالك">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-white/10 ring-1 ring-white/20">
            <BrandMark className="h-6 w-6" />
          </span>
          <span className={collapsed ? "lg:hidden" : ""}>
            <span className="block text-base font-extrabold tracking-tight text-white">نظملي</span>
            <span className="block text-xs font-semibold text-blue-200/70">مركز تحكم المالك</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="btn btn-ghost ms-auto px-2 text-blue-100 hover:bg-white/10 lg:hidden"
          aria-label="إغلاق القائمة"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => ({
          ...group,
          items: group.items.filter((item) => scopes.includes(item.scope)),
        }))
          .filter((group) => group.items.length > 0)
          .map((group) => (
          <section key={group.title} className="mt-4 first:mt-1">
            <h2
              className={`px-3 pb-1.5 text-[11px] font-extrabold tracking-wide text-blue-200/50 ${
                collapsed ? "lg:sr-only" : ""
              }`}
            >
              {group.title}
            </h2>
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const itemActive = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={itemActive ? "page" : undefined}
                      title={collapsed ? label : undefined}
                      className={`sidebar-navy-link ${collapsed ? "lg:justify-center lg:px-0" : ""}`}
                    >
                      <Icon size={17} className="shrink-0" aria-hidden="true" />
                      <span className={collapsed ? "lg:hidden" : ""}>{label}</span>
                      {href === "/owner/notifications" && pendingCount !== null && pendingCount > 0 ? (
                        <span className={`badge badge-danger ms-auto ${collapsed ? "lg:hidden" : ""}`}>
                          {formatNumber(pendingCount)}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="border-t border-white/10 p-3">
        <Link
          href="/owner/questions/new"
          className={`btn btn-primary w-full ${collapsed ? "lg:px-0" : ""}`}
          title="إضافة سؤال جديد"
        >
          <Plus size={16} aria-hidden="true" />
          <span className={collapsed ? "lg:hidden" : ""}>سؤال جديد</span>
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="btn btn-ghost mt-2 hidden w-full text-blue-100/80 hover:bg-white/10 hover:text-white lg:inline-flex"
          aria-pressed={collapsed}
          aria-label={collapsed ? "توسيع القائمة الجانبية" : "طي القائمة الجانبية"}
        >
          {collapsed ? (
            <PanelRightOpen size={16} aria-hidden="true" />
          ) : (
            <>
              <PanelRightClose size={16} aria-hidden="true" />
              <span>طي القائمة</span>
            </>
          )}
        </button>
      </div>
    </nav>
  );

  return (
    <div dir="rtl" className="min-h-screen text-ink">
      {/* درج الموبايل */}
      {mobileOpen ? (
        <button
          type="button"
          aria-label="إغلاق القائمة"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-navy/60 lg:hidden"
        />
      ) : null}
      <aside
        className={`sidebar-navy fixed inset-y-0 right-0 z-50 h-full w-72 shadow-raised transition-transform duration-200 lg:hidden ${
          mobileOpen ? "visible translate-x-0" : "invisible translate-x-full"
        }`}
        aria-hidden={!mobileOpen}
      >
        {sidebar}
      </aside>

      <div className="flex min-h-screen">
        <aside
          className={`sidebar-navy sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block ${
            collapsed ? "w-20" : "w-72"
          }`}
        >
          {sidebar}
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-line bg-surface">
            <div className="flex items-center gap-2 px-4 py-3 sm:px-6 lg:px-8">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="btn btn-ghost px-2 lg:hidden"
                aria-label="فتح القائمة"
                aria-expanded={mobileOpen}
              >
                <Menu size={20} aria-hidden="true" />
              </button>

              <nav aria-label="مسار الصفحة" className="min-w-0 text-sm">
                <ol className="flex items-center gap-1.5">
                  <li>
                    <Link href="/owner" className="font-bold text-ink-muted hover:text-ink">
                      مركز التحكم
                    </Link>
                  </li>
                  {active && active.href !== "/owner" ? (
                    <>
                      <li aria-hidden="true" className="text-ink-muted">/</li>
                      <li aria-current="page" className="truncate font-extrabold text-ink">
                        {active.label}
                      </li>
                    </>
                  ) : (
                    <>
                      <li aria-hidden="true" className="text-ink-muted">/</li>
                      <li aria-current="page" className="font-extrabold text-ink">نظرة عامة</li>
                    </>
                  )}
                </ol>
              </nav>

              <div className="ms-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="search btn btn-secondary min-w-0 justify-start gap-2 text-ink-muted sm:min-w-52"
                  aria-label="فتح البحث الشامل"
                >
                  <Search size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">بحث شامل…</span>
                  <kbd className="badge badge-quiet ms-auto hidden md:inline-flex" dir="ltr">
                    Ctrl K
                  </kbd>
                </button>

                <Link
                  href="/owner/notifications"
                  className="btn btn-ghost relative px-2.5"
                  aria-label={
                    pendingCount !== null && pendingCount > 0
                      ? `الإشعارات، ${formatNumber(pendingCount)} عنصر ينتظر`
                      : "الإشعارات"
                  }
                >
                  <Bell size={19} aria-hidden="true" />
                  {pendingCount !== null && pendingCount > 0 ? (
                    <span className="absolute -top-1 start-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger-600 px-1 text-[11px] font-extrabold text-white">
                      {formatNumber(pendingCount)}
                    </span>
                  ) : null}
                </Link>

                <ThemeToggle hideLabel />

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setAccountOpen((v) => !v)}
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    className="btn btn-secondary gap-1.5"
                  >
                    <ShieldCheck size={16} className="text-brand-teal" aria-hidden="true" />
                    <span className="hidden sm:inline">{roleLabel ?? "حساب المالك"}</span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                  {accountOpen ? (
                    <div role="menu" className="dropdown end-0 top-full mt-2" onMouseLeave={() => setAccountOpen(false)}>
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
                      <button
                        role="menuitem"
                        type="button"
                        onClick={signOut}
                        disabled={isSigningOut}
                        className="dropdown-item w-full text-danger-700 dark:text-danger-100"
                      >
                        <LogOut size={16} aria-hidden="true" />
                        {isSigningOut ? "بيخرج…" : "تسجيل خروج المالك"}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
            {signOutError ? (
              <p role="alert" className="alert alert-error mx-4 mb-3 sm:mx-6 lg:mx-8">
                {signOutError}
              </p>
            ) : null}
          </header>

          {children}
        </div>
      </div>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
