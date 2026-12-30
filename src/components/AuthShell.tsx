"use client";

/**
 * هيكل المصادقة الحرفي من الديمو المعتمد v10 (obShell):
 * هيدر (لوجو + تبديل تجربة طالب/مدرس + بحث Ctrl K + عن المنصة +
 * من الأول + ليلي)، هيرو «أنشئ حسابك، وابدأ رحلتك»
 * بالمستكشف والشيبس والستيبر الكبير، بطاقة نموذج يمين بشريط
 * «01 — خطوة 1 من 5» ولوحة كحلية يسار بنموذج اللوحة وشريط
 * التفعيل، فقاعة «نُظمي»، وشريط ثقة 4 عناصر.
 * الـ CSS منسوخ حرفيًا في globals.css تحت .nz-auth، والأيقونات
 * والمستكشف واللوجو SVG الديمو نفسه. الفرق الوحيد المعلن:
 * بلا شارة «نسخة تجريبية» لأن دي المنصة الحقيقية.
 */

import { useEffect, useState, type ReactNode } from "react";
import DemoIcon, { DemoExplorer, DemoLogoLock, DemoLogoMark, type DemoIconName } from "@/components/DemoIcon";
import { subjectStyle } from "@/config/subject-style";
import ModalPortal from "@/components/ModalPortal";
import { isTypingTarget } from "@/lib/keyboard";

export { DemoIcon };
import Link from "next/link";
import {
  STUDENT_SIGNUP_PANEL,
  TEACHER_SIGNUP_PANEL,
} from "@/components/signup-panels";

export const STUDENT_ONBOARDING_STEPS = [
  "إنشاء الحساب",
  "تأكيد البريد",
  "الصف الدراسي",
  "النظام والفصل",
  "الجاهزية",
] as const;

export function subjectDef(name: string) {
  const style = subjectStyle(name);
  const ic =
    style.icon === "arabic" ? "ع" : style.icon === "english" ? "A" : <DemoIcon name={style.icon} />;
  return { ic, c: style.color, soft: style.soft };
}

const TEACHER_GROUPS = ["الفيزياء", "الكيمياء", "الأحياء", "الرياضيات"].map((name) => {
  const style = subjectStyle(name);
  return { n: name.replace(/^ال/, ""), c: style.color, soft: style.soft };
});

const SEARCH_COMMANDS = [
  { label: "إنشاء حساب طالب", ic: "grad", tag: "طالب", href: "/student/signup" },
  { label: "دخول الطالب", ic: "grad", tag: "طالب", href: "/student/login" },
  { label: "إنشاء حساب مدرس", ic: "users", tag: "مدرس", href: "/signup" },
  { label: "دخول المدرس", ic: "users", tag: "مدرس", href: "/login" },
  { label: "عن المنصة — الشرح التعريفي", ic: "map", tag: "بداية", href: "/#explainer" },
  { label: "شرح المنصة — أهم مميزات الطالب والمدرس بصوت عربي", ic: "play", tag: "عام", href: "/#explainer" },
  { label: "الأسعار والأسئلة الشائعة", ic: "crown", tag: "عام", href: "/pricing" },
  { label: "مكتبة الكتب الرسمية", ic: "book", tag: "عام", href: "/library" },
  { label: "مسابقة نظملي", ic: "trophy", tag: "عام", href: "/contest" },
  { label: "نسيت كلمة السر؟", ic: "lock", tag: "عام", href: "/forgot-password" },
];

function SearchModal({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = SEARCH_COMMANDS.filter((c) => !q.trim() || c.label.includes(q.trim()));
  return (
    <ModalPortal scopeClass="nz-auth" onClose={onClose}>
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
                    <DemoIcon name={c.ic as DemoIconName} />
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
    </ModalPortal>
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (!searchOpen && isTypingTarget(e)) return;
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") setSearchOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searchOpen]);

  function toggleDark() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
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

            <aside
              className="ob-preview"
              style={idx === 0 ? { padding: ".75rem" } : undefined}
            >
              {idx === 0 ? (
                <img
                  src={teacher ? TEACHER_SIGNUP_PANEL : STUDENT_SIGNUP_PANEL}
                  alt={
                    teacher
                      ? "لوحة مدرس منظمة من أول يوم: مجموعاتي وحضور اليوم بالكيو آر وتصحيح كتابة اليد وتقارير أولياء الأمور"
                      : "مذاكرتك منظمة من أول يوم: مواد مفتوحة وبنك أسئلة بالشرح واختبار ونتيجة وأخطائي ومساعد المذاكرة"
                  }
                  width={1000}
                  height={teacher ? 856 : 851}
                  decoding="async"
                  style={{
                    display: "block",
                    width: "100%",
                    height: "auto",
                    borderRadius: "1rem",
                  }}
                />
              ) : teacher ? (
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
                  <DemoIcon name={f[0] as DemoIconName} />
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
