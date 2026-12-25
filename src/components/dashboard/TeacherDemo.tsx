import type { ReactNode } from "react";
import Link from "next/link";
import { Bell, Check, Crown, Map as MapIcon, type LucideIcon } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { toArabicDigits } from "@/lib/utils";

/**
 * قطع أجسام شاشات المدرس المنقولة حرفيًا من مصدر الديمو المعتمد:
 * شريط ربط واتساب المدرس (zWaStripHTML)، صف إجراءات الرئيسية
 * (x-teacher-quick)، بانلات x-panel، ومقاييس .metric مع spark().
 * بانر الترحيب الأزرق محذوف بسجل التعديلات فلا يُنقل هنا.
 */

export function Spark({ color }: { color: string }) {
  return (
    <svg className="spark" width="72" height="30" viewBox="0 0 72 30" aria-hidden="true">
      <path
        d="M2 24 14 18l10 5 12-12 11 6 10-11 13 4"
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M2 24 14 18l10 5 12-12 11 6 10-11 13 4v20H2Z" fill={color} opacity=".12" />
    </svg>
  );
}

export function DemoMetric({
  icon: Icon,
  iconBg,
  label,
  value,
  children,
  spark,
}: {
  icon?: LucideIcon;
  iconBg?: string;
  label: ReactNode;
  value: ReactNode;
  children?: ReactNode;
  spark?: string;
}) {
  return (
    <div className="nz-metric">
      {Icon ? (
        <span className="m-ic" style={{ background: iconBg }}>
          <Icon size={24} aria-hidden="true" />
        </span>
      ) : null}
      <span className="k">{label}</span>
      <div className="v">{value}</div>
      {children}
      {spark ? <Spark color={spark} /> : null}
    </div>
  );
}

/** zWaStripHTML حرفيًا — يظهر في الرئيسية والتقارير والحضور. */
export function TeacherWaStrip({ number }: { number: string | null }) {
  if (number) {
    return (
      <div className="nz-z-strip ok">
        <span className="z-dot" />
        <span>
          واتسابك مربوط: <b dir="ltr">{number}</b> — الرسايل بتتجهز وتفتح واتسابك، وانت اللي
          بتبعتها بنفسك.
        </span>
        <span className="sp">
          <Link href="/dashboard/settings#whatsapp" className="nz-mini-btn">
            إعدادات الربط
          </Link>
        </span>
      </div>
    );
  }
  return (
    <div className="nz-z-strip no">
      <span className="z-dot" />
      <span>
        <b>رقم واتسابك مش مربوط لسه.</b> اكتبه بإيدك في الإعدادات عشان تبعت النتائج والمتابعة
        لأولياء الأمور من رقمك انت.
      </span>
      <span className="sp">
        <Link href="/dashboard/settings#whatsapp" className="btn-teal px-4 py-2 text-sm">
          <Check size={16} aria-hidden="true" /> اربط رقمي
        </Link>
      </span>
    </div>
  );
}

/** x-teacher-quick حرفيًا: جولة/إشعاراتي/الأسعار/الليلي. */
export function TeacherHomeQuick({ pendingJoin }: { pendingJoin: number }) {
  return (
    <div className="nz-x-quick">
      <Link href="/dashboard/groups" className="nz-btn nz-violet nz-sm">
        <MapIcon size={16} aria-hidden="true" /> جولة تعريفية — ابدأ من هنا
      </Link>
      <Link href="/dashboard/join-requests" className="nz-ghost-btn">
        <Bell size={16} aria-hidden="true" /> إشعاراتي ({toArabicDigits(pendingJoin)})
      </Link>
      <Link href="/pricing" className="nz-ghost-btn">
        <Crown size={16} aria-hidden="true" /> الأسعار
      </Link>
      <ThemeToggle variant="demo" />
    </div>
  );
}

export function XPanel({
  title,
  children,
}: {
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="nz-x-panel">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
