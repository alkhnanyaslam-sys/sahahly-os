import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { AuthSteps, ExplorerMark } from "@/components/ExplorerPath";

/**
 * هيكل واحد خفيف مضيء لكل شاشات الدخول والتسجيل (الديمو المعتمد):
 * نموذج في بطاقة بيضاء، ولوحة مسار تعلم بالمستكشف ومسار تقدم مرقم.
 * اللوحة بتختفي على الموبايل، ويبقى الشعار ومسار التقدم فوق النموذج.
 */
const COPY = {
  teacher: {
    eyebrow: "للمدرس والسنتر",
    headline: "فصلك كله تحت سيطرتك، من شاشة واحدة",
    lines: [
      "ورق الطلبة يتصحح سؤالًا بسؤال، وأنت تعتمد الدرجة.",
      "الحضور بالكود، واشتراك الشهر في نفس الشاشة.",
      "نتائج أولياء الأمور من رقم الواتساب بتاعك أنت.",
    ],
    steps: ["الحساب", "تأكيد البريد", "ابدأ شغلك"],
    nodes: ["مجموعاتي", "الحضور", "التصحيح", "التقارير"],
  },
  student: {
    eyebrow: "للطالب",
    headline: "مذاكرتك رحلة منظمة، خطوة بخطوة",
    lines: [
      "شاشة «النهاردة» تقول لك ابدأ بإيه.",
      "كل سؤال تغلط فيه يرجع لك في وقته.",
      "كويز على أي درس، والنتيجة والشرح على طول.",
    ],
    steps: ["الحساب", "تأكيد البريد", "صفك وشعبتك"],
    nodes: ["موادي", "بنك الأسئلة", "أخطائي", "جولة امتحان"],
  },
} as const;

export default function AuthShell({
  audience,
  title,
  subtitle,
  children,
  footer,
  headerSlot,
  step = 0,
}: {
  audience: keyof typeof COPY;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerSlot?: ReactNode;
  /** الخطوة الحالية في مسار التقدم المرقم (٠ = الحساب). */
  step?: number;
}) {
  const copy = COPY[audience];

  return (
    <main className="entry-hero">
      <div className="shell grid items-stretch gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-12">
        {/* لوحة مسار التعلم المضيئة بالمستكشف: من lg وطالع */}
        <aside className="auth-panel-light hidden lg:flex lg:flex-col lg:justify-between">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
            <span className="brand-chip-lg">
              <BrandMark className="h-[22px] w-[22px]" />
            </span>
            <BrandLockup />
          </Link>

          <div className="mt-8">
            <p className="eyebrow">{copy.eyebrow}</p>
            <p className="mt-3 max-w-sm text-2xl font-extrabold leading-snug text-ink">
              {copy.headline}
            </p>
            <ul className="mt-5 space-y-2.5">
              {copy.lines.map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-sm leading-7 text-ink-soft">
                  <Check size={16} aria-hidden="true" className="text-accent mt-1.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* مسار منقط متعرج بعقد مرقمة والمستكشف واقف على عقدته */}
          <div className="relative mt-8 h-44" aria-hidden="true">
            <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <path d="M88 50 C 72 42, 60 44, 66 32 C 72 20, 88 20, 82 10 C 76 2, 56 4, 46 8" fill="none" stroke="var(--primary)" strokeOpacity="0.45" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 5" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="absolute -translate-x-1/2 -translate-y-full" style={{ left: "66%", top: "54%" }}>
              <ExplorerMark className="anim-float h-24 w-24" />
            </span>
            {[
              { x: 88, y: 83, lit: true },
              { x: 66, y: 53, lit: true },
              { x: 82, y: 17, lit: false },
              { x: 46, y: 13, lit: false },
            ].map((node, index) => (
              <span
                key={copy.nodes[index]}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                style={{ left: `${node.x}%`, top: `${node.y}%` }}
              >
                <span className={node.lit ? "path-node path-node-done !size-9 text-xs" : "path-node !size-9 text-xs"}>
                  {index + 1}
                </span>
                <span className="path-node-label">{copy.nodes[index]}</span>
              </span>
            ))}
          </div>

          <p className="mt-6 text-xs font-semibold text-ink-muted">نظّم واطمن</p>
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
              {headerSlot}
            </div>
          </div>

          <div className="card p-6 sm:p-8">
            <div className="hidden items-center justify-end gap-1.5 lg:flex">
              <AccessibilitySettings className="w-11 justify-center px-0" />
              {headerSlot}
            </div>
            <AuthSteps steps={[...copy.steps]} current={step} className="mb-6" />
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
