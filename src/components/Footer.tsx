import type React from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import BrandMark from "@/components/BrandMark";
import { CONTENT_REFERENCES } from "@/config/references";

/**
 * شعار الكلام: كلمتين تحت اللوجو. مكانهم هنا في ثابت واحد عشان تبديلهم
 * يبقى تعديل واحد، مش بحث في الماركب.
 */
export const BRAND_TAGLINE = "نظّم واطمن";

function BrandSvg({ path, viewBox = "0 0 24 24" }: { path: string; viewBox?: string }) {
  return (
    <svg viewBox={viewBox} className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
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

const BRAND_STYLES: Record<string, { bg: string; ring: string; hover: string }> = {
  whatsapp: { bg: "#25D366", ring: "#1DA851", hover: "#1eb356" },
  facebook: { bg: "#1877F2", ring: "#0f63cc", hover: "#166fe0" },
  linkedin: { bg: "#0A66C2", ring: "#084d92", hover: "#095aad" },
  telegram: { bg: "#229ED9", ring: "#1a7fae", hover: "#1e8ec2" },
  github: { bg: "#181717", ring: "#000000", hover: "#2a2a2a" },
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

const FOOTER_FEATURES = [
  "تصحيح فوري سؤال بسؤال بالذكاء الاصطناعي",
  "حضور بالكود واشتراك الشهر على شاشة واحدة",
  "بيشتغل على أي موبايل من غير تحميل تطبيق",
  "أسبوع تجريبي كامل من غير بطاقة بنكية",
  "مكتبة كتب الوزارة جوّه المنصة",
];

export default function Footer() {
  const { designer } = siteConfig;

  return (
    <footer className="no-print w-full border-t border-line bg-surface">
      <div className="mx-auto max-w-page px-4 pb-24 pt-12 sm:px-6 sm:pb-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="max-w-sm">
            <Link href="/" className="flex items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
              <span className="flex h-9 w-9 items-center justify-center rounded-[0.625rem] bg-sky-600 text-white">
                <BrandMark className="h-[20px] w-[20px]" />
              </span>
              <span className="text-[19px] font-extrabold leading-none tracking-tight text-ink">
                {siteConfig.nameAr}
              </span>
            </Link>
            <p className="mt-2 text-[13px] font-semibold leading-6 text-ink-muted">{BRAND_TAGLINE}</p>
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

        {/*
          المرجع في الفوتر: اللوجو الرسمي للوزارة بالحجم الكبير الدائري زي ما
          كان، وجنبه التلاتة التانية على بلاك بيضاء بنفس مقاسهم الحالي. تحت كل
          علامة وصفها زي ما هو، وبعد الصف اسم الوزارة والسطر الثابت وعنوان الدعم.
          مفيش فلتر ولا تلوين ولا تكبير فوق المصدر.
        */}
        <div className="mt-12 border-t border-line pt-8">
          <ul className="mx-auto grid max-w-md grid-cols-2 items-end justify-items-center gap-x-6 gap-y-8 sm:flex sm:max-w-none sm:flex-wrap sm:items-end sm:justify-center">
            {CONTENT_REFERENCES.map((ref) => (
              <li key={ref.name} className="flex flex-col items-center text-center">
                {ref.emblem ? (
                  <Image
                    src="/brand/ministry-emblem.png"
                    alt={ref.name}
                    width={140}
                    height={140}
                    className="block h-[104px] w-[104px] object-contain sm:h-[140px] sm:w-[140px]"
                  />
                ) : (
                  <span className="flex h-[56px] w-[56px] items-center justify-center rounded-lg bg-white p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ref.mark}
                      alt={ref.name}
                      width={ref.width}
                      height={ref.height}
                      loading="lazy"
                      decoding="async"
                      className="max-h-full w-auto object-contain"
                    />
                  </span>
                )}
                <p className="mt-2 max-w-[9rem] text-[13px] font-bold leading-6 text-ink">{ref.name}</p>
                <p className="mt-1 max-w-[9rem] text-xs leading-6 text-ink-muted">{ref.caption}</p>
              </li>
            ))}
          </ul>
          <p className="mx-auto mt-8 max-w-[24rem] text-center text-[0.95rem] font-semibold leading-8 text-ink-soft [text-wrap:balance]">
            الامتحانات والشرح والملخصات من مناهج وزارة التربية والتعليم المصرية
          </p>
          <p className="mx-auto mt-3 max-w-[34rem] text-center text-[11px] leading-6 text-ink-muted">
            المنصة نظام مستقل لإدارة العملية التعليمية، وتعتمد في بنوك أسئلتها ومواصفاتها على المقررات
            والمراجع الرسمية المعتمدة في جمهورية مصر العربية.
          </p>
          <p className="mt-4 text-center text-xs leading-6 text-ink-muted">
            الدعم والشكاوي:{" "}
            <a
              href="mailto:nazmleyy.os@gmail.com?subject=%D8%A7%D9%84%D8%AF%D8%B9%D9%85%20%D9%88%D8%A7%D9%84%D8%B4%D9%83%D8%A7%D9%88%D9%8A"
              className="font-bold text-sky-700 hover:underline"
              dir="ltr"
            >
              nazmleyy.os@gmail.com
            </a>
          </p>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p dir="ltr" lang="en" className="font-latin text-caption text-ink-muted">
            Design by <span className="font-semibold text-ink-soft">Eslam Sherif</span>
          </p>

          <ul className="flex items-center gap-2" aria-label="روابط التواصل الاجتماعي">
            {designer.socials.map((social) => {
              const brand = BRAND_STYLES[social.platform] ?? BRAND_STYLES.github;
              const path = BRAND_PATHS[social.platform];
              return (
                <li key={social.platform}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    style={
                      {
                        backgroundColor: brand.bg,
                        borderColor: brand.ring,
                        "--brand-hover": brand.hover,
                      } as React.CSSProperties
                    }
                    className="flex h-10 w-10 items-center justify-center rounded-control border text-white shadow-sm transition-[background-color,transform,box-shadow] duration-200 ease-smooth hover:-translate-y-0.5 hover:bg-[var(--brand-hover)] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  >
                    {path ? <BrandSvg path={path} /> : null}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>

        {/* كل بند هنا حاجة المنتج بيعملها فعلًا، مفيش تقييم ولا عدد مستخدمين ولا ختم. */}
        <ul className="mt-8 grid gap-3 border-t border-line pt-6 text-caption font-semibold text-ink-soft sm:grid-cols-2 lg:grid-cols-3">
          {FOOTER_FEATURES.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check size={15} aria-hidden="true" className="mt-1 shrink-0 text-sky-600" />
              <span className="leading-7">{item}</span>
            </li>
          ))}
        </ul>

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
          © 2026 <span dir="ltr" lang="en" className="font-latin">NAZEMLY OS</span> — جميع الحقوق محفوظة
        </p>
      </div>
    </footer>
  );
}
