import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { Check } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import AccessibilitySettings from "@/components/AccessibilitySettings";

/**
 * هيكل واحد لكل شاشات الدخول والتسجيل: نموذج على اليمين، ولوحة علامة على الشمال.
 * اللوحة بتختفي على الموبايل، والشعار بيتحوّل لسطر واحد فوق النموذج.
 */
const COPY = {
  teacher: {
    eyebrow: "للمدرس والسنتر",
    headline: "فصلك كله تحت سيطرتك، من شاشة واحدة",
    lines: [
      "ورق الطلبة يتصحح سؤالًا بسؤال، وأنت تعتمد الدرجة.",
      "الحضور بالكود، واشتراك الشهر في نفس الشاشة.",
      "تقارير جاهزة للطباعة لكل طالب، في آخر الشهر.",
    ],
  },
  student: {
    eyebrow: "للطالب",
    headline: "مذاكرتك رحلة منظمة، خطوة بخطوة",
    lines: [
      "شاشة «النهاردة» تقول لك ابدأ بإيه.",
      "كل سؤال تغلط فيه يرجع لك في وقته.",
      "كويز على أي درس، والنتيجة والشرح على طول.",
    ],
  },
} as const;

export default function AuthShell({
  audience,
  title,
  subtitle,
  children,
  footer,
  headerSlot,
}: {
  audience: keyof typeof COPY;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerSlot?: ReactNode;
}) {
  const copy = COPY[audience];

  return (
    <main className="mx-auto w-full max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid items-stretch gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-12">
        {/* لوحة العلامة: تظهر من lg وطالع، وفي الموبايل يبقى الشعار فوق النموذج */}
        <aside className="auth-panel hidden rounded-panel p-8 lg:flex lg:flex-col lg:justify-between">
          <div className="">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-control bg-white/10 text-white ring-1 ring-inset ring-white/15">
                <BrandMark className="h-[22px] w-[22px]" />
              </span>
              <span className="flex flex-col leading-none text-white">
                <span className="text-base font-extrabold tracking-tight">نظملي</span>
                <span
                  dir="ltr"
                  lang="en"
                  className="mt-1 font-latin text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55"
                >
                  NAZEMLY OS
                </span>
              </span>
            </Link>
          </div>

          <div className="">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">{copy.eyebrow}</p>
            <p className="mt-4 max-w-sm text-2xl font-extrabold leading-snug text-white">
              {copy.headline}
            </p>
            <ul className="mt-6 space-y-3">
              {copy.lines.map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-sm leading-7 text-white/70">
                  <Check size={16} aria-hidden="true" className="mt-1.5 shrink-0 text-sky-300" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <Image
            src={audience === "student" ? "/illustrations/student-study.svg" : "/illustrations/hero-classroom.svg"}
            unoptimized
            alt={audience === "student" ? "طالب بيذاكر من منصة نظملي" : "مدرّسة مع طلابها في سنتر تعليمي"}
            width={1200}
            height={audience === "student" ? 570 : 750}
            loading="lazy"
            sizes="520px"
            className="mt-8 aspect-[2/1] w-full rounded-card border border-white/10 object-cover"
          />

          <p className="mt-6 text-xs font-semibold text-white/50">نظّم واطمن</p>
        </aside>

        <div className="min-w-0">
          <div className="mb-6 flex items-center justify-between gap-3 lg:hidden">
            <Link href="/" className="flex min-h-11 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-sky-600 text-white">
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
            <h1 className="title mt-1 lg:mt-0">{title}</h1>
            {subtitle ? <p className="mt-2 text-sm leading-7 text-ink-muted">{subtitle}</p> : null}
            {children}
          </div>

          {footer ? <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div> : null}
        </div>
      </div>
    </main>
  );
}
