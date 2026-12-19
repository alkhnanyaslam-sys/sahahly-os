import type { ComponentType, SVGProps } from "react";
import Link from "next/link";
import { Github, Linkedin, Facebook, MessageCircle } from "lucide-react";
import { siteConfig, type SocialPlatform } from "@/config/site";
import BrandMark from "@/components/BrandMark";

type IconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;

const ICONS: Record<SocialPlatform, IconComponent> = {
  github: Github as IconComponent,
  linkedin: Linkedin as IconComponent,
  facebook: Facebook as IconComponent,
  whatsapp: MessageCircle as IconComponent,
  telegram: MessageCircle as IconComponent,
};

const PRODUCT_LINKS = [
  { label: "المميزات", href: "/#features" },
  { label: "قسم الطالب", href: "/#students" },
  { label: "أسئلة شائعة", href: "/faq" },
];

const LEGAL_LINKS = [
  { label: "سياسة الخصوصية", href: "/privacy" },
  { label: "شروط الاستخدام", href: "/terms" },
];

const ACCESS_LINKS = [
  { label: "بوابة تسليم الطلاب", href: "/submit" },
  { label: "تسجيل دخول المدرس", href: "/login" },
  { label: "دخول الطالب", href: "/student/login" },
  { label: "اعمل حساب طالب", href: "/student/signup" },
];

export default function Footer() {
  const { designer } = siteConfig;

  return (
    <footer className="no-print w-full border-t border-line bg-surface">
      <div className="mx-auto max-w-page px-4 pb-24 pt-12 sm:px-6 sm:pb-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="max-w-sm">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[0.625rem] bg-sky-600 text-white">
                <BrandMark className="h-[20px] w-[20px]" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="text-[15px] font-extrabold tracking-tight text-ink">{siteConfig.nameAr}</span>
                <span
                  dir="ltr"
                  lang="en"
                  className="mt-[3px] font-latin text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-muted"
                >
                  {siteConfig.name}
                </span>
              </span>
            </Link>
            <p className="mt-4 text-caption leading-7 text-ink-muted">
              تصحيح ورق الطلبة، والحضور بالكود، واشتراك الشهر، وحساب للطالب يراجع أخطاءه — في نظام واحد.
            </p>
          </div>

          <nav aria-label="روابط المنصة">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">المنصة</h2>
            <ul className="mt-3 space-y-2">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:text-sky-700"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="روابط الدخول">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">الدخول</h2>
            <ul className="mt-3 space-y-2">
              {ACCESS_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:text-sky-700"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-caption text-ink-muted">
            تصميم{" "}
            <span dir="ltr" lang="en" className="font-latin font-semibold text-ink-soft">
              Eslam Sherif
            </span>
          </p>

          <ul className="flex items-center gap-2" aria-label="روابط التواصل الاجتماعي">
            {designer.socials.map((social) => {
              const Icon = ICONS[social.platform];
              return (
                <li key={social.platform}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className="flex h-10 w-10 items-center justify-center rounded-control border border-line text-ink-muted transition-colors duration-200 ease-smooth hover:border-line-strong hover:bg-surface-muted hover:text-ink"
                  >
                    <Icon size={17} aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>

        <nav aria-label="روابط قانونية" className="mt-6">
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-start">
            {LEGAL_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-caption font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:text-sky-700"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <p className="mt-4 text-center text-xs leading-6 text-ink-muted sm:text-right">
          © 2026 <span dir="ltr" lang="en" className="font-latin">NAZEMLY OS</span> — جميع الحقوق محفوظة لـ{" "}
          <span dir="ltr" lang="en" className="font-latin">Eslam Sherif</span>
        </p>
      </div>
    </footer>
  );
}
