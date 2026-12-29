"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import { formatNumber } from "@/lib/utils";
import ModalPortal from "@/components/ModalPortal";
import { isTypingTarget } from "@/lib/keyboard";

/**
 * هيكل مركز تحكم المالك: Sidebar بمجموعات قابلة للطي (درج على الموبايل)،
 * Top Nav فيه مسار الصفحة وبحث شامل Ctrl+K وإشعارات وثيم و{roleLabel ?? "حساب المالك"}.
 * صفحة الدخول من غير Sidebar ولا بحث.
 */

type NavItem = { href: string; label: string; icon: DemoIconName; scope: string };

/**
 * أقسام المالك الـ19 بترتيب وأسماء الديمو المعتمد حرفيًا.
 * الصفحات الأصلية الزائدة (تحليلات/مستخدمون/مواد/حسابات/نتائج/مدفوعات/أمان)
 * باقية بروابطها وتُفتح من تبويبات داخل قسمها المدمج — لا وظيفة محذوفة.
 */
const NAV_ITEMS: NavItem[] = [
  { href: "/owner", label: "نظرة عامة", icon: "home", scope: "dashboard.view" },
  { href: "/owner/notifications?view=notifications", label: "إشعارات الطلاب والمدرسين", icon: "bell", scope: "notifications.manage" },
  { href: "/owner/notifications?view=announcements", label: "إعلانات المنصة", icon: "spark", scope: "notifications.manage" },
  { href: "/owner/students", label: "الطلاب", icon: "grad", scope: "users.view" },
  { href: "/owner/teachers", label: "المدرسون", icon: "users", scope: "users.view" },
  { href: "/owner/questions", label: "بنك الأسئلة", icon: "database", scope: "content.view" },
  { href: "/owner/books", label: "الكتب والمصادر", icon: "book", scope: "books.view" },
  { href: "/owner/curriculum", label: "المناهج والأنظمة", icon: "map", scope: "subjects.manage" },
  { href: "/owner/quizzes", label: "الاختبارات والنتائج", icon: "clipboard", scope: "quizzes.view" },
  { href: "/owner/video", label: "قسم الفيديو والمتابعة", icon: "play", scope: "subscriptions.manage" },
  { href: "/owner/subscriptions", label: "الاشتراكات والباقات", icon: "crown", scope: "subscriptions.manage" },
  { href: "/owner/billing", label: "المدفوعات وتفعيل واتساب", icon: "wallet", scope: "payments.manage" },
  { href: "/owner/growth", label: "النمو والبرومو والعمولات", icon: "chart", scope: "payments.view" },
  { href: "/owner/quality", label: "الجودة", icon: "shield", scope: "content.review" },
  { href: "/owner/ingestion", label: "الاستيراد AI", icon: "bot", scope: "ingestion.manage" },
  { href: "/owner/jobs", label: "المهام والعمليات", icon: "sliders", scope: "jobs.view" },
  { href: "/owner/backup", label: "النسخ الاحتياطي", icon: "download", scope: "backup.manage" },
  { href: "/owner/roles", label: "الأدوار والصلاحيات", icon: "lock", scope: "roles.manage" },
  { href: "/owner/settings", label: "الإعدادات", icon: "gear", scope: "settings.view" },
  { href: "/owner/audit", label: "سجل النشاط والأمان", icon: "doc", scope: "audit.view" },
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
    <ModalPortal scopeClass="nz-owner" onClose={onClose}>
    <div
      className="nz-x-search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="البحث الشامل"
      onClick={onClose}
    >
      <div
        className="nz-x-search-panel"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="nz-x-search-head">
          <DemoIcon name="search" size={18} className="shrink-0" />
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
            className="nz-x-search-input"
            aria-label="بحث شامل"
          />
          <button type="button" onClick={onClose} className="nz-x-ghost shrink-0 px-2" aria-label="إغلاق البحث">
            <DemoIcon name="x" size={16} />
          </button>
        </div>
        <div className="nz-x-search-body">
          {query.trim().length < 2 ? (
            <p className="nz-x-search-note">
              اكتب حرفين على الأقل للبحث في المستخدمين والأسئلة والكتب والمواد والاختبارات.
            </p>
          ) : state === "loading" ? (
            <div className="space-y-2 p-2" aria-label="جارٍ البحث">
              <div className="nz-x-skeleton h-10 w-full" />
              <div className="nz-x-skeleton h-10 w-full" />
              <div className="nz-x-skeleton h-10 w-2/3" />
            </div>
          ) : state === "error" ? (
            <p role="alert" className="nz-x-alert error m-2">تعذّر تنفيذ البحث دلوقتي. جرّب تاني بعد شوية.</p>
          ) : flat.length === 0 ? (
            <p className="nz-x-search-note">
              مفيش نتائج مطابقة لـ «{query.trim()}».
            </p>
          ) : (
            groups.map((group) => (
              <section key={group.key} className="nz-x-search-group">
                <h3>{group.label}</h3>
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
                          className={`nz-x-search-row${index === highlight ? " on" : ""}`}
                        >
                          <span className="min-w-0">
                            <b>{item.title}</b>
                            {item.subtitle ? (
                              <span className="sub">{item.subtitle}</span>
                            ) : null}
                          </span>
                          <DemoIcon name="arrow" size={15} className="shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
        <p className="nz-x-search-foot">
          الأسهم للتنقل، Enter للفتح، Esc للإغلاق.
        </p>
      </div>
    </div>
    </ModalPortal>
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
        if (!searchOpen && isTypingTarget(event)) return;
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoginPage, searchOpen]);

  useEffect(() => {
    if (isLoginPage || !scopes.includes("notifications.manage")) return;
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
  }, [isLoginPage, scopes]);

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
      <div dir="rtl" className="nz-owner min-h-screen nz-x-ink">
        {children}
      </div>
    );
  }

  const items = NAV_ITEMS.filter((item) => scopes.includes(item.scope));
  const sidebar = (
    <aside className="nz-oside w-full shrink-0 lg:w-[262px]">
      <Link href="/owner" className="nz-logo-lock" aria-label="مركز تحكم المالك">
        {/* الشعار الرسمي نفسه كما في شريط المدرس ودخول المالك — هوية واحدة */}
        <BrandMark className="h-[38px] w-[38px] shrink-0" />
        <span className="lt">
          <b>نظملي</b>
          <span dir="ltr" lang="en">NAZEMLY</span>
        </span>
      </Link>
      <span className="nz-role-tag">
        <DemoIcon name="crown" size={14} /> لوحة تحكم المالك — Owner
      </span>
      <nav className="nz-onav" aria-label="أقسام المالك">
        {items.map(({ href, label, icon }) => {
          const active = isActive(pathname, href, view);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={active ? "on" : undefined}>
              <span className="nic">
                <DemoIcon name={icon} size={19} />
              </span>
              {label}
              {href.startsWith("/owner/notifications?view=notifications") && pendingCount !== null && pendingCount > 0 ? (
                <span className="nz-count-badge ms-auto grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold text-white">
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
          <DemoIcon name="lock" size={19} />
        </span>
        {isSigningOut ? "بيخرج…" : "تسجيل خروج المالك"}
      </button>
      {signOutError ? (
        <p role="alert" className="nz-x-side-error">
          {signOutError}
        </p>
      ) : null}
    </aside>
  );

  return (
    <div dir="rtl" className="nz-owner min-h-screen nz-x-ink">
      <div className="flex min-h-screen flex-col lg:flex-row">
        {sidebar}
        <main className="nz-omain min-w-0 flex-1">
          <div className="nz-app-top no-print">
            <span className="nz-top-chip">
              <DemoIcon name="crown" size={22} />
              <span>
                <b dir="ltr" lang="en">Owner Control Center</b>
                <span>تحكم كامل في المنصة</span>
              </span>
            </span>
            <button type="button" onClick={() => setSearchOpen(true)} className="nz-top-search" aria-label="فتح البحث الشامل">
              <DemoIcon name="search" size={18} className="shrink-0" />
              ابحث عن قسم أو طالب أو مدرس…
              <kbd dir="ltr">Ctrl + K</kbd>
            </button>
            {scopes.includes("notifications.manage") ? (
              <>
                <Link href="/owner/notifications?view=notifications" className="nz-x-btn teal">
                  <DemoIcon name="bell" size={16} />
                  إشعار للطلاب والمدرسين
                </Link>
                <Link
                  href="/owner/notifications?view=announcements"
                  className="nz-x-btn amber"
                >
                  <DemoIcon name="spark" size={16} />
                  إعلان
                </Link>
              </>
            ) : null}
            <ThemeToggle variant="owner" hideLabel />
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-label="المعاينة وتبديل الحساب"
                className="nz-icon-btn"
              >
                <DemoIcon name="eye" size={20} />
              </button>
              {accountOpen ? (
                <div role="menu" className="nz-x-menu end-0 top-full mt-2" onMouseLeave={() => setAccountOpen(false)}>
                  <p>المعاينة وتبديل الحساب</p>
                  <Link role="menuitem" href="/student" className="nz-x-menu-item" onClick={() => { try { window.localStorage.setItem("nz_owner_preview", "1"); } catch {} }}>
                    <DemoIcon name="eye" size={16} /> معاينة كطالب
                  </Link>
                  <Link role="menuitem" href="/dashboard" className="nz-x-menu-item" onClick={() => { try { window.localStorage.setItem("nz_owner_preview", "1"); } catch {} }}>
                    <DemoIcon name="eye" size={16} /> معاينة كمدرس
                  </Link>
                  <Link role="menuitem" href="/login" className="nz-x-menu-item">
                    <DemoIcon name="refresh" size={16} /> تبديل الحساب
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
