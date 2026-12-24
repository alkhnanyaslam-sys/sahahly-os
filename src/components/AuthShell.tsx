"use client";

/**
 * هيكل المصادقة الحرفي من الديمو المعتمد v10 (obShell):
 * هيدر (لوجو + تبديل تجربة طالب/مدرس + بحث Ctrl K + عن المنصة +
 * من الأول + ليلي)، بانر ترحيب، هيرو «أنشئ حسابك، وابدأ رحلتك»
 * بالمستكشف والشيبس والستيبر الكبير، بطاقة نموذج يمين بشريط
 * «01 — خطوة 1 من 5» ولوحة كحلية يسار بنموذج اللوحة وشريط
 * التفعيل، فقاعة «نُظمي»، وشريط ثقة 4 عناصر.
 * الـ CSS منسوخ حرفيًا في globals.css تحت .nz-auth، والأيقونات
 * والمستكشف واللوجو SVG الديمو نفسه. الفرق الوحيد المعلن:
 * بلا شارة «نسخة تجريبية» لأن دي المنصة الحقيقية.
 */

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";

export const STUDENT_ONBOARDING_STEPS = [
  "إنشاء الحساب",
  "تأكيد البريد",
  "الصف الدراسي",
  "النظام والفصل",
  "الجاهزية",
] as const;

/* أيقونات الديمو نفسها (مسارات SVG حرفية من المرجع). */
const ICON_PATHS: Record<string, string> = {
  grad: '<path d="M2.8 9.3 12 5l9.2 4.3L12 13.6Z"/><path d="M6.5 11.3v4.6c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.6"/><path d="M21.2 9.3v5.2"/>',
  users:
    '<circle cx="9" cy="8.5" r="3.4"/><path d="M3.5 19.5c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.8" cy="9.5" r="2.7"/><path d="M16.2 14.9c2.3.2 3.9 1.7 4.4 4.1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20.5 20.5-4.8-4.8"/>',
  spark:
    '<path d="M12 3.5 13.8 9 19.5 10.5 13.8 12 12 17.5 10.2 12 4.5 10.5 10.2 9Z"/><path d="M18.8 15.8l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/>',
  restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.2 3.8v4.4h4.4"/>',
  flame:
    '<path d="M12 3.2c.6 3.4-1.2 5-2.7 6.6C7.9 11.3 6.8 12.8 6.8 15a5.2 5.2 0 0 0 10.4 0c0-2-1-3.4-2-4.8-.3 1-1 1.8-2 2.2.4-3-.2-6.4-1.2-9.2Z"/>',
  check: '<path d="m4.5 12.8 5 5L19.5 7"/>',
  shield:
    '<path d="M12 3.5 5 6v5.5c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6Z"/><path d="m9 11.8 2.2 2.2 4-4.4"/>',
  bolt: '<path d="M13 2.8 5.2 13.2H11L9.8 21.2 18.8 10H13Z"/>',
  heart:
    '<path d="M12 20.3C6.4 16.6 3.8 13.4 3.8 10A4.4 4.4 0 0 1 12 7.2 4.4 4.4 0 0 1 20.2 10c0 3.4-2.6 6.6-8.2 10.3Z"/>',
  layers:
    '<path d="m12 3.8 8.5 4.4L12 12.6 3.5 8.2Z"/><path d="m4.3 12.7 7.7 4 7.7-4"/><path d="m4.3 16.7 7.7 4 7.7-4"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 6 7.5-6"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7Z"/><path d="M5 18.5V4.5"/><path d="M9 7.5h6"/>',
  flask:
    '<path d="M10 3.5h4M10.8 3.5v5.2L5.6 18a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L13.2 8.7V3.5"/><path d="M8 14.5h8"/>',
  landmark:
    '<path d="m3.5 9.5 8.5-5 8.5 5"/><path d="M5.5 9.5v8M10 9.5v8M14 9.5v8M18.5 9.5v8"/><path d="M3.5 20.5h17M4 17.5h16"/>',
  map: '<path d="m9 4.5-5 2v13l5-2 6 2 5-2v-13l-5 2Z"/><path d="M9 4.5v13M15 6.5v13"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  atom: '<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)"/>',
  dna: '<path d="M8 3.5c0 5 8 5 8 8.5S8 16.5 8 20.5M16 3.5c0 5-8 5-8 8.5s8 4.5 8 8.5"/><path d="M8.8 6.5h6.4M8.8 17.5h6.4M9.8 12h4.4"/>',
  sigma: '<path d="M17.5 5.5H8l6 6.5-6 6.5h9.5"/>',
  globe:
    '<circle cx="12" cy="12" r="8.7"/><path d="M3.3 12h17.4M12 3.3c2.4 2.5 3.6 5.4 3.6 8.7s-1.2 6.2-3.6 8.7c-2.4-2.5-3.6-5.4-3.6-8.7s1.2-6.2 3.6-8.7Z"/>',
  brain:
    '<path d="M9.5 4.5A3.5 3.5 0 0 0 6 8a4 4 0 0 0-1.5 7.6A3.8 3.8 0 0 0 9.5 19Z"/><path d="M14.5 4.5A3.5 3.5 0 0 1 18 8a4 4 0 0 1 1.5 7.6 3.8 3.8 0 0 1-5 3.4Z"/><path d="M12 4.5v15"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  crown: '<path d="M4 17.5 5.6 8l4.6 3.6L12 6l1.8 5.6L18.4 8 20 17.5Z"/><path d="M5 20.5h14"/>',
  play: '<circle cx="12" cy="12" r="8.7"/><path d="M10.2 8.7v6.6L15.6 12Z" fill="currentColor" stroke="none"/>',
};

export function DemoIcon({ name }: { name: string }) {
  return (
    <svg
      className="ic-svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] ?? ICON_PATHS.spark }}
    />
  );
}

export function DemoLogoMark({ size }: { size: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f7bff" />
          <stop offset=".55" stopColor="#1457e6" />
          <stop offset="1" stopColor="#0bb39a" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="58" height="58" rx="16" fill={`url(#${id})`} />
      <path
        d="M20 46V19l24 27V19"
        fill="none"
        stroke="#fff"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="47" cy="15" r="4.5" fill="#f2a93b" />
    </svg>
  );
}

export function DemoLogoLock({ dark = false }: { dark?: boolean }) {
  return (
    <div className={`logo-lock${dark ? " dark" : ""}`}>
      <DemoLogoMark size={46} />
      <span className="lt">
        <b>نظملي</b>
        <span>NAZEMLY OS</span>
      </span>
    </div>
  );
}

/** مستكشف الديمو نفسه، SVG حرفي من المرجع. */
export function DemoExplorer({ width }: { width: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const exb = `exb${uid}`;
  const exm = `exm${uid}`;
  return (
    <svg
      width={width}
      viewBox="0 0 360 268"
      role="img"
      aria-label="مستكشف نظملي يحمل خريطة رحلة التعلم"
    >
      <defs>
        <linearGradient id={exb} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14c8ab" />
          <stop offset=".5" stopColor="#1457e6" />
          <stop offset="1" stopColor="#7b5cff" />
        </linearGradient>
        <linearGradient id={exm} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdf6df" />
          <stop offset=".5" stopColor="#e6f4e4" />
          <stop offset="1" stopColor="#d9ecfb" />
        </linearGradient>
      </defs>
      <path d="M14 196 C70 150 40 96 104 82 C160 70 176 118 238 96 C282 80 300 52 344 44" fill="none" stroke="#9db9ea" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 13" />
      <path d="M22 228 C96 196 150 232 224 204 C278 184 316 196 348 178" fill="none" stroke="#c9b8fb" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 13" />
      <g fill="#7b5cff">
        <path d="M66 44l2.4 6.6L75 53l-6.6 2.4L66 62l-2.4-6.6L57 53l6.6-2.4Z" />
        <path d="M316 118l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8Z" fill="#0bb39a" />
        <circle cx="292" cy="40" r="4" fill="#f2a93b" />
        <circle cx="42" cy="120" r="3.4" fill="#1457e6" />
      </g>
      <g stroke="#0a9a7d" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M52 196c0-22-4-34-16-46" />
        <path d="M58 196c2-24 10-38 24-48" />
        <path d="M55 196c0-18 1-30 0-44" />
      </g>
      <g fill="#12b58f">
        <ellipse cx="34" cy="146" rx="13" ry="7" transform="rotate(-38 34 146)" />
        <ellipse cx="84" cy="144" rx="13" ry="7" transform="rotate(34 84 144)" />
        <ellipse cx="55" cy="140" rx="8" ry="14" />
      </g>
      <path d="M38 196h40l-5 22H43Z" fill="#0d9db8" />
      <rect x="30" y="222" width="76" height="13" rx="4" fill="#1457e6" />
      <rect x="38" y="236" width="64" height="12" rx="4" fill="#7b5cff" />
      <rect x="34" y="222" width="10" height="13" fill="#0bb39a" />
      <path d="M118 238c-8-52 2-104 34-128 24-18 58-16 78 4 22 22 26 74 16 124Z" fill={`url(#${exb})`} />
      <ellipse cx="182" cy="196" rx="40" ry="46" fill="#eef4ff" opacity=".92" />
      <path d="M128 108c2-30 26-50 54-50s52 20 54 50c1 26-20 44-54 44s-55-18-54-44Z" fill="#fff" />
      <path d="M124 96c4-30 28-48 58-48 24 0 44 12 52 32-18-8-38-12-58-11-20 1-38 10-52 27Z" fill="#eef4ff" />
      <path d="M120 100c16-24 40-34 66-32 20 1 36 9 46 20l-8 8c-28-14-66-13-96 10Z" fill="#1457e6" />
      <circle cx="164" cy="112" r="5.4" fill="#0a1e46" />
      <circle cx="202" cy="112" r="5.4" fill="#0a1e46" />
      <circle cx="166" cy="110" r="1.8" fill="#fff" />
      <circle cx="204" cy="110" r="1.8" fill="#fff" />
      <path d="M174 126c5 5 13 5 18 0" fill="none" stroke="#0a1e46" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="148" cy="124" r="6" fill="#ffd9e2" />
      <circle cx="218" cy="124" r="6" fill="#ffd9e2" />
      <g>
        <path d="M168 150l42-13v66l-42 13Z" fill={`url(#${exm})`} stroke="#c8d9ef" strokeWidth="2" />
        <path d="M210 137l44 12v66l-44-12Z" fill="#eaf6ef" stroke="#c8d9ef" strokeWidth="2" />
        <path d="M254 149l40-12v66l-40 12Z" fill={`url(#${exm})`} stroke="#c8d9ef" strokeWidth="2" />
        <path d="M180 196c14-4 12-18 26-20 15-2 16 12 30 10 13-2 14-16 28-20" fill="none" stroke="#7b5cff" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 8" />
        <path d="M182 168c10 6 22 2 28-4M226 196c10-8 24-6 32 2" fill="none" stroke="#8fd0b8" strokeWidth="3" strokeLinecap="round" />
        <path d="M272 138c-7 0-11 5-11 10 0 8 11 16 11 16s11-8 11-16c0-5-4-10-11-10Z" fill="#7b5cff" />
        <circle cx="272" cy="148" r="4" fill="#fff" />
      </g>
      <path d="M132 178c14 12 28 18 42 20" fill="none" stroke="#0d43b8" strokeWidth="17" strokeLinecap="round" />
      <circle cx="178" cy="199" r="10" fill="#fff" />
      <g transform="rotate(38 322 226)">
        <rect x="316" y="196" width="11" height="44" rx="3" fill="#1457e6" />
        <path d="M316 240h11l-5.5 13Z" fill="#f2c894" />
        <path d="M319.5 248h4l-2 5Z" fill="#0a1e46" />
      </g>
    </svg>
  );
}

const SUBJECT_DEFS: Record<string, { ic: ReactNode; c: string; soft: string }> = {
  "الفيزياء": { ic: <DemoIcon name="atom" />, c: "#2563eb", soft: "#eaf1fe" },
  "الكيمياء": { ic: <DemoIcon name="flask" />, c: "#0aa88f", soft: "#e3f6f1" },
  "الأحياء": { ic: <DemoIcon name="dna" />, c: "#22a35c", soft: "#e6f5ec" },
  "الرياضيات": { ic: <DemoIcon name="sigma" />, c: "#7c6ce8", soft: "#efedfd" },
  "اللغة العربية": { ic: "ع", c: "#f2a93b", soft: "#fdf3e0" },
  "اللغة الإنجليزية": { ic: "A", c: "#ef5d7a", soft: "#fdeef1" },
  "التاريخ": { ic: <DemoIcon name="landmark" />, c: "#b07a45", soft: "#f7efe4" },
  "الجغرافيا": { ic: <DemoIcon name="globe" />, c: "#0891b2", soft: "#e0f4f9" },
  "الفلسفة والمنطق": { ic: <DemoIcon name="brain" />, c: "#8b5cf6", soft: "#f1eafd" },
  "علوم متكاملة": { ic: <DemoIcon name="flask" />, c: "#0aa88f", soft: "#e3f6f1" },
};

export function subjectDef(name: string) {
  return SUBJECT_DEFS[name] ?? { ic: <DemoIcon name="book" />, c: "#2563eb", soft: "#eaf1fe" };
}

const TEACHER_GROUPS = [
  { n: "فيزياء", c: "#2563eb", soft: "#eaf1fe" },
  { n: "كيمياء", c: "#0aa88f", soft: "#e3f6f1" },
  { n: "أحياء", c: "#22a35c", soft: "#e6f5ec" },
  { n: "رياضيات", c: "#7c6ce8", soft: "#efedfd" },
];

const SEARCH_COMMANDS = [
  { label: "إنشاء حساب طالب", ic: "grad", tag: "طالب", href: "/student/signup" },
  { label: "دخول الطالب", ic: "grad", tag: "طالب", href: "/student/login" },
  { label: "إنشاء حساب مدرس", ic: "users", tag: "مدرس", href: "/signup" },
  { label: "دخول المدرس", ic: "users", tag: "مدرس", href: "/login" },
  { label: "عن المنصة — الشرح التعريفي", ic: "map", tag: "بداية", href: "/#explainer" },
  { label: "شرح المنصة — عرض تفاعلي 24 ثانية", ic: "play", tag: "عام", href: "/#explainer" },
  { label: "الأسعار والأسئلة الشائعة", ic: "crown", tag: "عام", href: "/pricing" },
  { label: "نسيت كلمة السر؟", ic: "lock", tag: "عام", href: "/forgot-password" },
];

function SearchModal({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = SEARCH_COMMANDS.filter((c) => !q.trim() || c.label.includes(q.trim()));
  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="بحث سريع"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="search-modal" style={{ margin: "-1.5rem" }}>
          <div className="shead">
            <span style={{ fontSize: "1.2rem" }}>
              <DemoIcon name="search" />
            </span>
            <input
              autoFocus
              placeholder="دور على قسم… مثال: بنك الأسئلة، الحضور"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="بحث"
            />
            <kbd>Esc</kbd>
          </div>
          <div style={{ maxHeight: "55vh", overflowY: "auto", padding: ".4rem 0" }}>
            {list.length ? (
              list.map((c) => (
                <Link key={c.label} href={c.href} className="cmd" onClick={onClose}>
                  <span>
                    <DemoIcon name={c.ic} />
                  </span>
                  {c.label}
                  <span
                    className={`tag pill ${c.tag === "مدرس" ? "violet" : c.tag === "طالب" ? "blue" : "grey"}`}
                  >
                    {c.tag}
                  </span>
                </Link>
              ))
            ) : (
              <div className="empty">
                <span className="eic">
                  <DemoIcon name="search" />
                </span>
                مفيش نتائج لـ «{q}»
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AuthShell({
  audience,
  step = 0,
  showSteps = true,
  switchMode = "signup",
  bubble,
  previewName,
  previewSubjects,
  heroTitle,
  heroText,
  children,
}: {
  audience: "student" | "teacher";
  /** الخطوة الحالية 0..4 في تأهيل الديمو الخمس خطوات. */
  step?: number;
  showSteps?: boolean;
  switchMode?: "login" | "signup";
  bubble?: ReactNode;
  previewName?: string;
  previewSubjects?: string[];
  heroTitle?: ReactNode;
  heroText?: string;
  children: ReactNode;
}) {
  const teacher = audience === "teacher";
  const labels = [...STUDENT_ONBOARDING_STEPS];
  const idx = Math.min(Math.max(step, 0), 4);
  const [bannerOff, setBannerOff] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    try {
      setBannerOff(window.sessionStorage.getItem("nz_welcome_off") === "1");
    } catch {
      /* بلا تخزين — البانر يفضل ظاهر */
    }
    setIsDark(document.documentElement.classList.contains("dark"));
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") setSearchOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function toggleDark() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.dispatchEvent(new Event("nazemly:theme-change"));
    setIsDark(next);
  }

  const firstName =
    (previewName ?? "").trim().split(/\s+/)[0] || (teacher ? "أستاذنا" : "بطل");
  const subs = (previewSubjects?.length
    ? previewSubjects
    : ["الفيزياء", "الكيمياء", "الأحياء", "اللغة العربية", "اللغة الإنجليزية"]
  ).slice(0, 6);

  const feats: Array<[string, string, string, string]> = [
    ["shield", "#1457e6", "بيانات آمنة", "حسابك محمي بالكامل"],
    ["bolt", "#0bb39a", "سريع وواضح", "إنهاء الإعداد في دقائق"],
    ["heart", "#7b5cff", "محفّز للاستمرار", "متابعة تقدمك خطوة بخطوة"],
    ["layers", "#0a2154", "كل المواد جاهزة", "بدون خطوات إضافية"],
  ];

  return (
    <main className="nz-auth">
      <div className="ob-bg">
        <div className="ob-wrap fade-in">
          <header className="ob-head">
            <Link href="/" aria-label="نظملي — الصفحة الرئيسية" style={{ textDecoration: "none" }}>
              <DemoLogoLock dark />
            </Link>
            <div className="sp">
              <div className="seg" role="tablist" aria-label="تبديل التجربة">
                <Link
                  href={switchMode === "login" ? "/student/login" : "/student/signup"}
                  className={!teacher ? "on" : ""}
                  aria-current={!teacher ? "page" : undefined}
                >
                  <DemoIcon name="grad" /> تجربة الطالب
                </Link>
                <Link
                  href={switchMode === "login" ? "/login" : "/signup"}
                  className={`teacher${teacher ? " on" : ""}`}
                  aria-current={teacher ? "page" : undefined}
                >
                  <DemoIcon name="users" /> تجربة المدرس
                </Link>
              </div>
              <button type="button" className="ghost-btn" onClick={() => setSearchOpen(true)}>
                <DemoIcon name="search" /> بحث <kbd>Ctrl K</kbd>
              </button>
              <Link href="/#explainer" className="ghost-btn">
                <DemoIcon name="spark" /> عن المنصة
              </Link>
              <Link href="/" className="ghost-btn">
                <DemoIcon name="restart" /> من الأول
              </Link>
              <button
                type="button"
                className="ghost-btn"
                onClick={toggleDark}
                aria-label="تبديل الوضع الليلي"
                aria-pressed={isDark}
              >
                <DemoIcon name="clock" /> {isDark ? "نهاري" : "ليلي"}
              </button>
            </div>
          </header>

          {!bannerOff ? (
            <div className="x-banner blue" role="status">
              <span className="pill">ترحيب</span>
              <span className="pill">الكل (طلاب + مدرسون)</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <b>أهلًا بيك في نظملي</b>
                <p>
                  كل موادك مفتوحة تلقائيًا حسب صفك ونظامك وشعبتك — ابدأ من «النهاردة».
                </p>
              </div>
              <button
                type="button"
                className="ghost-btn"
                style={{
                  background: "rgba(255,255,255,.18)",
                  color: "inherit",
                  borderColor: "rgba(255,255,255,.4)",
                  fontWeight: 800,
                }}
                aria-label="إخفاء الإعلان"
                onClick={() => {
                  setBannerOff(true);
                  try {
                    window.sessionStorage.setItem("nz_welcome_off", "1");
                  } catch {
                    /* تجاهل */
                  }
                }}
              >
                ✕ إخفاء
              </button>
            </div>
          ) : null}

          <section className={`ob-hero${idx === 0 && showSteps ? "" : " compact"}`}>
            <div>
              {heroTitle ?? (
                <h1>
                  أنشئ حسابك، وابدأ <span className="hl">رحلتك</span>
                </h1>
              )}
              <p>
                {heroText ??
                  "خمس خطوات واضحة، بدون تعقيد. من إنشاء الحساب إلى فتح منصتك بجميع المواد تلقائيًا — لتتفرغ للتعلم فقط."}
              </p>
              {showSteps ? (
                <div className="ob-steps">
                  {labels.map((label, i) => (
                    <span key={label} style={{ display: "contents" }}>
                      {i ? (
                        <span className={`sline${i <= idx ? " done" : ""}`}>
                          <i />
                        </span>
                      ) : null}
                      <span className={`stp${i === idx ? " on" : i < idx ? " done" : ""}`}>
                        <span className="sdot">
                          {i < idx ? <DemoIcon name="check" /> : i + 1}
                        </span>
                        <b>{label}</b>
                      </span>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="explorer-rel">
              <DemoExplorer width={idx === 0 && showSteps ? 380 : 300} />
              <span className="float-chip" style={{ top: "6%", insetInlineStart: "4%" }}>
                <DemoIcon name="flame" /> خطوة بخطوة
              </span>
              <span className="float-chip" style={{ bottom: "4%", insetInlineEnd: "2%" }}>
                <DemoIcon name="check" /> يومك الأول يبدأ الآن
              </span>
            </div>
          </section>

          <div className="ob-grid">
            <section className="ob-card">
              {showSteps ? (
                <div className={`ob-tab${idx % 2 ? " v" : ""}`}>
                  <span className="tnum">0{idx + 1}</span>
                  <span>
                    {`خطوة ${idx + 1} من 5 — ${labels[idx]}`}
                  </span>
                </div>
              ) : null}
              <div className="ob-body">{children}</div>
            </section>

            <aside className="ob-preview">
              {teacher ? (
                <>
                  <h3>لوحة مدرس منظمة من أول يوم</h3>
                  <p>
                    مجموعاتك وحضور اليوم وتصحيح كتابة اليد وتقارير أولياء الأمور — كلها
                    جاهزة فور فتح المنصة.
                  </p>
                  <div className="mini-dash">
                    <div className="md-head">
                      <DemoLogoMark size={30} />
                      <b>لوحة المدرس</b>
                      <span className="pill violet num" style={{ marginInlineStart: "auto" }}>
                        144 طالب
                      </span>
                    </div>
                    <div className="mini-subs">
                      {TEACHER_GROUPS.map((g) => (
                        <div key={g.n} className="mini-sub">
                          <span className="sic" style={{ background: g.soft, color: g.c }}>
                            <DemoIcon name="users" />
                          </span>
                          {g.n}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="pv-foot">
                    <div className="pv-strip">
                      <DemoIcon name="check" /> حضور بـ QR وتصحيح ذكي وتقارير واتساب
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <span
                    className="pill"
                    style={{
                      background: "rgba(255,255,255,.14)",
                      color: "#cfe0ff",
                      alignSelf: "flex-start",
                      marginBottom: ".7rem",
                    }}
                  >
                    النتيجة — بدون اختيار مواد
                  </span>
                  <h3>تفتح منصتك بجميع المواد تلقائيًا</h3>
                  <p>
                    بدون اختيار يدوي للمواد — كل موادك جاهزة من أول دخول، على حسب صفك
                    ونظامك وشعبتك.
                  </p>
                  <div className="mini-dash">
                    <div className="md-head">
                      <DemoLogoMark size={30} />
                      <b>{`أهلًا يا ${firstName}، أكمل من حيث توقفت`}</b>
                    </div>
                    <div className="bar" style={{ marginBottom: ".8rem" }}>
                      <i style={{ width: "32%" }} />
                    </div>
                    <div className="mini-subs">
                      {subs.map((s) => {
                        const d = subjectDef(s);
                        return (
                          <div key={s} className="mini-sub">
                            <span className="sic" style={{ background: d.soft, color: d.c }}>
                              {d.ic}
                            </span>
                            {s}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pv-foot">
                    <div className="pv-strip">
                      <DemoIcon name="check" /> تم تفعيل جميع المواد وفق نظامك وصفك
                      تلقائيًا
                    </div>
                  </div>
                </>
              )}
            </aside>
          </div>

          {bubble ? (
            <p className="small muted" style={{ marginTop: "1rem", textAlign: "center" }}>
              {bubble}
            </p>
          ) : null}

          <footer className="ob-feats">
            {feats.map((f) => (
              <div key={f[2]} className="ob-feat">
                <span className="fic" style={{ background: f[1] }}>
                  <DemoIcon name={f[0]} />
                </span>
                <div>
                  <b>{f[2]}</b>
                  <span>{f[3]}</span>
                </div>
              </div>
            ))}
          </footer>
        </div>
      </div>
      {searchOpen ? <SearchModal onClose={() => setSearchOpen(false)} /> : null}
    </main>
  );
}
