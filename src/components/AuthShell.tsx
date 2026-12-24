import type { ReactNode } from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  Check,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  QrCode,
  Users,
} from "lucide-react";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import ThemeToggle from "@/components/ThemeToggle";
import { AuthSteps, ExplorerMark } from "@/components/ExplorerPath";

/**
 * هيكل الدخول/إنشاء الحساب/التأهيل بلغة الديمو المعتمد:
 * اختيار طالب/مدرس، شريط خطوات مرقم، ومعاينة جانبية حقيقية —
 * للطالب «كل المواد مفتوحة تلقائيًا» وللمدرس معاينة لوحته.
 * تأهيل الطالب 5 خطوات: إنشاء الحساب ← تأكيد البريد ← الصف
 * الدراسي ← النظام والفصل ← الجاهزية. بلا فوتر تسويقي.
 */
export const STUDENT_ONBOARDING_STEPS = [
  "إنشاء الحساب",
  "تأكيد البريد",
  "الصف الدراسي",
  "النظام والفصل",
  "الجاهزية",
] as const;

const TEACHER_STEPS = ["إنشاء الحساب", "تأكيد البريد", "ابدأ شغلك"] as const;

const STUDENT_SUBJECTS = ["عربي", "إنجليزي", "فيزياء", "كيمياء", "أحياء", "رياضيات", "تاريخ", "جغرافيا"];

function AudienceSwitch({ audience, mode }: { audience: "student" | "teacher"; mode: "login" | "signup" }) {
  const studentHref = mode === "login" ? "/student/login" : "/student/signup";
  const teacherHref = mode === "login" ? "/login" : "/signup";
  const base =
    "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control px-3 text-sm font-extrabold transition-colors";
  return (
    <div
      className="mb-5 grid grid-cols-2 gap-1.5 rounded-card border border-line bg-surface-muted p-1.5"
      role="group"
      aria-label="اختيار نوع الحساب"
    >
      <Link
        href={studentHref}
        aria-current={audience === "student" ? "page" : undefined}
        className={`${base} ${audience === "student" ? "bg-[var(--primary)] text-white shadow-[0_4px_0_#1e40af]" : "text-ink-soft hover:bg-surface hover:text-ink"}`}
      >
        <GraduationCap size={17} aria-hidden="true" />
        أنا طالب
      </Link>
      <Link
        href={teacherHref}
        aria-current={audience === "teacher" ? "page" : undefined}
        className={`${base} ${audience === "teacher" ? "bg-[var(--accent)] text-white shadow-[0_4px_0_#077a67]" : "text-ink-soft hover:bg-surface hover:text-ink"}`}
      >
        <Users size={17} aria-hidden="true" />
        أنا مدرس
      </Link>
    </div>
  );
}

function StudentPreview() {
  return (
    <div className="mt-8">
      <p className="eyebrow">للطالب</p>
      <p className="mt-3 max-w-sm text-2xl font-extrabold leading-snug text-ink">
        كل المواد مفتوحة تلقائيًا
      </p>
      <p className="mt-2 max-w-sm text-sm leading-7 text-ink-soft">
        على أساس صفك ونظامك وشعبتك، من غير ما تختار مواد بنفسك ومن غير خلط مناهج.
      </p>
      <div className="mt-5 flex flex-wrap gap-2" aria-label="أمثلة مواد تفتح تلقائيًا حسب الصف والشعبة">
        {STUDENT_SUBJECTS.map((subject) => (
          <span
            key={subject}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-pill border border-primary-soft bg-surface px-3 text-caption font-bold text-ink-soft"
          >
            <Check size={13} aria-hidden="true" className="text-accent" />
            {subject}
          </span>
        ))}
      </div>
      <ul className="mt-6 space-y-2.5">
        {[
          "شاشة «النهاردة» تقول لك ابدأ بإيه",
          "كويز على أي درس، والنتيجة والشرح على طول",
          "كل سؤال تغلط فيه يرجع لك في وقته",
        ].map((line) => (
          <li key={line} className="flex items-start gap-2.5 text-sm leading-7 text-ink-soft">
            <BookOpenCheck size={16} aria-hidden="true" className="mt-1.5 shrink-0 text-accent" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeacherPreview() {
  const tiles = [
    { icon: Users, label: "مجموعاتي وطلابي" },
    { icon: QrCode, label: "الحضور بالكود" },
    { icon: ClipboardCheck, label: "التصحيح والاعتماد" },
    { icon: LayoutDashboard, label: "التقارير والاشتراكات" },
  ];
  return (
    <div className="mt-8">
      <p className="eyebrow">للمدرس والسنتر</p>
      <p className="mt-3 max-w-sm text-2xl font-extrabold leading-snug text-ink">
        فصلك كله تحت سيطرتك، من شاشة واحدة
      </p>
      <div className="mt-5 rounded-panel border border-line bg-surface p-4 shadow-card" aria-label="معاينة لوحة المدرس">
        <p className="flex items-center gap-2 text-sm font-extrabold text-ink">
          <LayoutDashboard size={16} aria-hidden="true" className="text-primary" />
          لوحة المدرس
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {tiles.map((tile) => (
            <span
              key={tile.label}
              className="flex min-h-14 flex-col items-start justify-center gap-1 rounded-card bg-surface-muted px-3 py-2 text-caption font-bold text-ink-soft"
            >
              <tile.icon size={16} aria-hidden="true" className="text-accent" />
              {tile.label}
            </span>
          ))}
        </div>
        <p className="mt-3 border-t border-line pt-3 text-caption leading-6 text-ink-muted">
          نتائج أولياء الأمور من رقم الواتساب بتاعك أنت، وكل مدرس بياناته منفصلة عن غيره.
        </p>
      </div>
    </div>
  );
}

export default function AuthShell({
  audience,
  title,
  subtitle,
  children,
  footer,
  headerSlot,
  step = 0,
  showSteps = true,
  switchMode,
}: {
  audience: "student" | "teacher";
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerSlot?: ReactNode;
  /** الخطوة الحالية في شريط التأهيل المرقم. */
  step?: number;
  showSteps?: boolean;
  /** اختيار طالب/مدرس في شاشات الدخول وإنشاء الحساب. */
  switchMode?: "login" | "signup";
}) {
  const steps = audience === "student" ? [...STUDENT_ONBOARDING_STEPS] : [...TEACHER_STEPS];

  return (
    <main className="entry-hero">
      <div className="shell grid items-stretch gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12">
        <aside className="auth-panel-light hidden lg:flex lg:flex-col">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
            <span className="brand-chip-lg">
              <BrandMark className="h-[22px] w-[22px]" />
            </span>
            <BrandLockup />
          </Link>
          {audience === "student" ? <StudentPreview /> : <TeacherPreview />}
          <div className="mt-auto flex items-end justify-between gap-4 pt-8">
            <p className="text-xs font-bold text-ink-muted">نظّم واطمن</p>
            <ExplorerMark className="anim-float h-24 w-24" />
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-5 flex items-center justify-between gap-3 lg:hidden">
            <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
              <span className="brand-chip">
                <BrandMark className="h-[20px] w-[20px]" />
              </span>
              <BrandLockup />
            </Link>
            <div className="flex items-center gap-1.5">
              <AccessibilitySettings className="w-11 justify-center px-0" />
              {headerSlot ?? <ThemeToggle className="w-11 justify-center px-0" hideLabel />}
            </div>
          </div>

          <div className="card p-5 sm:p-8">
            <div className="mb-4 hidden items-center justify-end gap-1.5 lg:flex">
              <AccessibilitySettings className="w-11 justify-center px-0" />
              {headerSlot ?? <ThemeToggle className="w-11 justify-center px-0" hideLabel />}
            </div>
            {switchMode ? <AudienceSwitch audience={audience} mode={switchMode} /> : null}
            {showSteps ? <AuthSteps steps={steps} current={step} className="mb-6" /> : null}
            <h1 className="title">{title}</h1>
            {subtitle ? <p className="mt-2 text-sm leading-7 text-ink-muted">{subtitle}</p> : null}
            {children}
          </div>

          {footer ? <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div> : null}
        </div>
      </div>
    </main>
  );
}
