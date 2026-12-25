import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import DemoIcon, { DemoExplorer, type DemoIconName } from "@/components/student/DemoIcon";
import InstallApp from "@/components/InstallApp";
import StudentSignOut from "@/components/student/StudentSignOut";
import { DarkToggleButton } from "@/components/student/DemoControls";

/**
 * أجسام شاشات الطالب منقولة حرفيًا من مصدر الديمو المعتمد
 * (subjectCard / subjectMapNote / xAccountCard / ySessionCard / x-quick)
 * بنفس الكلاسات والترتيب والنصوص، والبيانات الحقيقية بس هي اللي بتتبدل:
 * مفيش تقدم/فصول وهمية، ومفيش بانر ترحيب أزرق (سجل التعديلات #1).
 */

export interface SubjectStyle {
  icon: DemoIconName | "arabic" | "english";
  color: string;
  soft: string;
}

/** SUBJECT_DEFS الديمو حرفيًا (أيقونة/لون/خلفية لكل مادة). */
export const SUBJECT_STYLE: Record<string, SubjectStyle> = {
  "الفيزياء": { icon: "atom", color: "#2563eb", soft: "#eaf1fe" },
  "الكيمياء": { icon: "flask", color: "#0aa88f", soft: "#e3f6f1" },
  "الأحياء": { icon: "dna", color: "#22a35c", soft: "#e6f5ec" },
  "الرياضيات": { icon: "sigma", color: "#7c6ce8", soft: "#efedfd" },
  "اللغة العربية": { icon: "arabic", color: "#f2a93b", soft: "#fdf3e0" },
  "اللغة الإنجليزية": { icon: "english", color: "#ef5d7a", soft: "#fdeef1" },
  "التاريخ": { icon: "landmark", color: "#b07a45", soft: "#f7efe4" },
  "الجغرافيا": { icon: "globe", color: "#0891b2", soft: "#e0f4f9" },
  "الفلسفة والمنطق": { icon: "brain", color: "#8b5cf6", soft: "#f1eafd" },
  "علوم متكاملة": { icon: "flask", color: "#0aa88f", soft: "#e3f6f1" },
};

export function subjectStyle(name: string): SubjectStyle {
  const exact = SUBJECT_STYLE[name];
  if (exact) return exact;
  const key = Object.keys(SUBJECT_STYLE).find(
    (k) => name.includes(k.replace(/^ال/, "")) || k.includes(name)
  );
  return key ? SUBJECT_STYLE[key]! : { icon: "book", color: "#2563eb", soft: "#eaf1fe" };
}

export function SubjectGlyph({ name }: { name: string }) {
  const style = subjectStyle(name);
  if (style.icon === "arabic") return <>ع</>;
  if (style.icon === "english") return <>A</>;
  return <DemoIcon name={style.icon} />;
}

/** subjectCard الديمو: top + sic + open-tag + meta، ببيانات حقيقية. */
export function SubjectCard({
  name,
  href,
  metaLeft,
  metaRight,
  pill,
}: {
  name: string;
  href: string;
  metaLeft?: ReactNode;
  metaRight?: ReactNode;
  pill?: ReactNode;
}) {
  const style = subjectStyle(name);
  return (
    <Link
      href={href}
      className="subject"
      style={{ "--sc": style.color, textDecoration: "none", display: "block" } as CSSProperties}
    >
      <div className="top">
        <span className="sic" style={{ background: style.soft, color: style.color }}>
          <SubjectGlyph name={name} />
        </span>
        <span>
          <b>{name}</b>
          {metaLeft ? <span className="small muted" style={{ display: "block" }}>{metaLeft}</span> : null}
        </span>
        <span className="open-tag">مفتوح</span>
      </div>
      {pill ? (
        <span className="pill teal" style={{ marginTop: ".6rem" }}>{pill}</span>
      ) : (
        <div className="meta">
          <span>{metaRight ?? "من بنك الأسئلة"}</span>
          <b style={{ color: style.color }}>ابدأ التدريب</b>
        </div>
      )}
    </Link>
  );
}

/** subjectMapNote الديمو حرفيًا ببيانات صف الطالب الحقيقية. */
export function SubjectMapNote({
  gradeName,
  trackName,
}: {
  gradeName?: string | null;
  trackName?: string | null;
}) {
  const parts = [gradeName, trackName].filter(Boolean).join(" • ");
  return (
    <section className="card mt note-card">
      <h3>
        <DemoIcon name="map" /> خريطة موادك
      </h3>
      <p className="card-sub">
        {parts ? `${parts} — ` : ""}المواد دي بس اللي تخصك، من غير خلط مع مناهج
        تانية. نفس المواد في الترمين، والمحتوى والدروس بتتغير حسب الترم.
      </p>
    </section>
  );
}

/** xAccountCard الديمو (أول عنصر في ملفي/الإعدادات) ببريد حقيقي. */
export function AccountSecurityCard({ email }: { email: string | null }) {
  return (
    <section className="card mb" id="x-account" aria-label="حسابي والأمان">
      <h3>
        <DemoIcon name="shield" /> حسابي والأمان
      </h3>
      <div className="x-acct" style={{ marginTop: ".7rem" }}>
        <span className="pill green">✓ بريد موثق</span>
        <span className="em" dir="ltr">{email ?? "—"}</span>
        <span className="pill blue">الدخول: البريد وكلمة السر</span>
      </div>
      <p className="card-sub" style={{ margin: ".6rem 0" }}>
        ده البريد اللي سجلت بيه، وبيوصلك عليه كود التحقق حتى لو دخلت بجوجل.
      </p>
      <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap" }}>
        <a href="#student-password" className="btn sm" style={{ textDecoration: "none" }}>
          <DemoIcon name="lock" /> تعيين كلمة سر
        </a>
        <DarkToggleButton />
      </div>
    </section>
  );
}

/** ySessionCard الديمو: جلسة محفوظة + زر تثبيت واحد + تبديل/خروج. */
export function SessionCard({
  fullName,
  email,
}: {
  fullName: string;
  email: string | null;
}) {
  return (
    <section className="y-session-card" id="y-session-card" aria-label="جلسة محفوظة">
      <h3>
        <DemoIcon name="shield" /> جلسة محفوظة على الجهاز ده
      </h3>
      <p className="card-sub">
        مسجل كـ<b>طالب</b> — {fullName}
        {email ? (
          <>
            {" "}• <b dir="ltr">{email}</b>
          </>
        ) : null}
        <br />
        لما تقفل وتفتح تاني هتدخل مباشرة للوحتك من غير إعادة إدخال بياناتك.
        الجلسة الآمنة من السيرفر وبتفضل ثابتة على جهازك.
      </p>
      <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: ".8rem", alignItems: "center" }}>
        <InstallApp variant="ghost" label="ثبّت نظملي على الشاشة الرئيسية" />
        <StudentSignOut label="تبديل حساب" />
        <StudentSignOut label="تسجيل خروج" />
      </div>
    </section>
  );
}

/** x-quick الديمو في الاشتراك/المدفوعات: كل الأسعار والاسترداد. */
export function PricingQuick() {
  return (
    <div className="x-quick">
      <Link href="/student/billing" className="btn sm" style={{ textDecoration: "none" }}>
        <DemoIcon name="crown" /> كل الأسعار والاسترداد والأسئلة الشائعة
      </Link>
    </div>
  );
}

/** بطاقة «مش لاقي مادة؟» من secSubjects حرفيًا. */
export function MissingSubjectCard() {
  return (
    <section
      className="card mt"
      style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}
    >
      <DemoExplorer width={136} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <h3>مش لاقي مادة؟</h3>
        <p className="card-sub">
          موادك بتتحدد من صفك ونظامك وشعبتك وترمك اللي أكدتهم عند إنشاء الحساب.
          راجع بياناتك من ملفي الدراسي.
        </p>
      </div>
      <Link href="/student/profile" className="btn line sm" style={{ textDecoration: "none" }}>
        ملفي الدراسي
      </Link>
      <Link href="/student/lessons" className="btn sm" style={{ textDecoration: "none" }}>
        دروسي
      </Link>
    </section>
  );
}

/** ring الديمو حرفيًا: حلقة نتيجة 104px بنفس الألوان. */
export function ResultRing({ percent }: { percent: number }) {
  const color = percent >= 50 ? "#0aa88f" : "#f2a93b";
  const r = 44;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="ring" role="img" aria-label={`النتيجة ${percent}٪`}>
      <svg width="104" height="104" viewBox="0 0 104 104">
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--d-line2)" strokeWidth="10" />
        <circle
          cx="52"
          cy="52"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.min(100, Math.max(0, percent)) / 100)}
        />
      </svg>
      <div className="c">
        <b className="num">{percent}٪</b>
        <span>النتيجة</span>
      </div>
    </div>
  );
}

/** spark الديمو حرفيًا: خط مقاييس النهاردة 72×30 بنفس المسار. */
export function DemoSpark({ color }: { color: string }) {
  return (
    <svg className="spark" width="72" height="30" viewBox="0 0 72 30" aria-hidden="true">
      <path d="M2 24 14 18l10 5 12-12 11 6 10-11 13 4" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 24 14 18l10 5 12-12 11 6 10-11 13 4v20H2Z" fill={color} opacity=".12" />
    </svg>
  );
}
