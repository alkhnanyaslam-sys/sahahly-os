import Link from "next/link";
import { Mail, MessageCircle } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import InstallApp from "@/components/InstallApp";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import ServiceStatus from "@/components/entry/ServiceStatus";

/**
 * فوتر الديمو المعتمد: كحلي كامل، سوشيال واتساب/فيسبوك/لينكدإن/
 * تيليجرام فقط، دعم وتواصل، FAQ/خصوصية/شروط، حالة خدمة/إمكانية
 * وصول/تثبيت كتطبيق، Developed by Eslam، وحقوق نظملي.
 * لا فوتر تسويقي قديم ولا مميزات مكررة.
 */
export const BRAND_TAGLINE = "نظّم واطمن";
export const SUPPORT_EMAIL = "nazmleyy.os@gmail.com";
export const SUPPORT_WHATSAPP = "https://wa.me/201016295024";

function BrandSvg({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const BRAND_PATHS: Record<string, string> = {
  whatsapp:
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884a9.82 9.82 0 0 1 6.988 2.898 9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0 0 20.464 3.488",
  facebook:
    "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073",
  linkedin:
    "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065m1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
  telegram:
    "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0m4.962 7.224c.1-.002.321.023.465.14a.5.5 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635",
};

/* سوشيال الديمو فقط: واتساب/فيسبوك/لينكدإن/تيليجرام. */
const SOCIAL_LINKS = [
  { platform: "whatsapp", label: "نظملي على واتساب", href: SUPPORT_WHATSAPP },
  { platform: "facebook", label: "نظملي على فيسبوك", href: "https://www.facebook.com/share/1M8ejDiHtp/" },
  { platform: "linkedin", label: "إسلام شريف على لينكدإن", href: "https://www.linkedin.com/in/eslam-sherif-5555b1449" },
  { platform: "telegram", label: "نظملي على تيليجرام", href: "https://t.me/nazemlyos" },
] as const;

const PAGE_LINKS = [
  { label: "الأسعار", href: "/pricing" },
  { label: "أسئلة شائعة", href: "/faq" },
  { label: "سياسة الخصوصية", href: "/privacy" },
  { label: "شروط الاستخدام", href: "/terms" },
];

export default function Footer({ platformName: _platformName = "NAZEMLY OS" }: { platformName?: string }) {
  void _platformName;
  return (
    <footer className="no-print w-full text-white" style={{ backgroundColor: "#0c1a36" }}>
      <div className="shell pb-24 pt-12 sm:pb-14">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
          <div>
            <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
              <span className="brand-chip !shadow-none ring-1 ring-white/20">
                <BrandMark className="h-[22px] w-[22px]" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="text-lg font-extrabold">نظملي</span>
                <span dir="ltr" lang="en" className="mt-1 font-latin text-[10px] font-semibold uppercase tracking-[0.24em] text-white/60">
                  NAZEMLY OS
                </span>
              </span>
            </Link>
            <p className="mt-3 text-sm font-semibold text-white/80">{BRAND_TAGLINE}</p>
            <p className="mt-2 max-w-sm text-caption leading-7 text-white/65">
              مذاكرتك رحلة منظمة، وفصلك كله تحت سيطرتك — للطالب والمدرس والسنتر في مصر.
            </p>
            <ul className="mt-5 flex items-center gap-2" aria-label="روابط التواصل الاجتماعي">
              {SOCIAL_LINKS.map((social) => (
                <li key={social.platform}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className="flex h-11 w-11 items-center justify-center rounded-control bg-white/10 text-white ring-1 ring-white/15 transition-colors hover:bg-white/20"
                  >
                    <BrandSvg path={BRAND_PATHS[social.platform]} />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <nav aria-label="صفحات نظملي">
            <h2 className="text-sm font-extrabold">صفحات نظملي</h2>
            <ul className="mt-3 space-y-1">
              {PAGE_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-white/75 underline-offset-4 hover:text-white hover:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ServiceStatus compact />
              <AccessibilitySettings hideLabel={false} />
            </div>
          </nav>

          <div>
            <h2 className="text-sm font-extrabold">الدعم والتواصل</h2>
            <p className="mt-3 text-caption leading-7 text-white/65">
              كلّمنا واتساب أو بريد وبنرد في أقرب وقت. لو في صيانة مجدولة هتظهر لك
              صفحة صيانة واضحة وبياناتك محفوظة زي ما هي.
            </p>
            <div className="mt-3 flex flex-col items-start gap-1">
              <a
                href={SUPPORT_WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 font-bold text-white underline-offset-4 hover:underline"
              >
                <MessageCircle size={16} aria-hidden="true" />
                دعم نظملي على واتساب
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("الدعم والشكاوى")}`}
                className="inline-flex min-h-11 items-center gap-2 font-bold text-white underline-offset-4 hover:underline"
              >
                <Mail size={16} aria-hidden="true" />
                <span dir="ltr" className="font-latin">{SUPPORT_EMAIL}</span>
              </a>
            </div>
            <div className="mt-4 text-ink">
              <InstallApp variant="strip" />
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-white/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p dir="ltr" lang="en" className="font-latin text-caption text-white/70">
            Developed by{" "}
            <a
              href={SUPPORT_WHATSAPP}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-bold text-white underline-offset-4 hover:underline"
            >
              Eslam
            </a>
          </p>
          <p className="text-xs leading-6 text-white/60">
            © 2026 <span dir="ltr" lang="en" className="font-latin">NAZEMLY OS</span> — جميع الحقوق محفوظة لنظملي
          </p>
        </div>
      </div>
    </footer>
  );
}
