import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Rubik } from "next/font/google";
import "./globals.css";
import "@/components/magic/magic.css";
import ChromeGate from "@/components/ChromeGate";
import { siteConfig } from "@/config/site";
import { getPlatformSettings } from "@/lib/platform-settings";
import CopyGuard from "@/components/CopyGuard";
import SplashIntro from "@/components/SplashIntro";
import WhatsAppCta from "@/components/WhatsAppCta";
import FloatingScrollGuard from "@/components/FloatingScrollGuard";
import ToastProvider from "@/components/Toast";

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex-arabic",
});

const rubik = Rubik({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-rubik",
});

export async function generateMetadata(): Promise<Metadata> {
  // اسم المنصة من إعدادات المالك (كاش 30 ثانية، وفشل القراءة بيرجع
  // للاسم الحالي) — تغييره من الإعدادات بيبان في العنوان والهوية.
  const { platformName } = await getPlatformSettings();
  return {
    metadataBase: new URL(siteConfig.url),
    title: {
      default: "نظملي — مذاكرتك رحلة منظمة وفصلك كله تحت سيطرتك",
      template: `%s | ${platformName}`,
    },
    description: siteConfig.description,
    applicationName: platformName,
    appleWebApp: { capable: true, title: "نظملي", statusBarStyle: "black-translucent" },
    authors: [{ name: siteConfig.designer.name }],
    creator: siteConfig.designer.name,
    icons: {
      // مقاس 16 و32 مش نسخة مصغّرة من العلامة: الشكل المبسّط ده اللي بيقرأ في التاب.
      icon: [
        { url: "/api/icon/16.png", sizes: "16x16", type: "image/png" },
        { url: "/api/icon/32.png", sizes: "32x32", type: "image/png" },
        { url: "/api/icon/48.png", sizes: "48x48", type: "image/png" },
        { url: "/api/icon/192.png", sizes: "192x192", type: "image/png" },
        { url: "/api/icon/512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/api/icon/180.png", sizes: "180x180", type: "image/png" }],
    },
    openGraph: {
      type: "website",
      locale: "ar_EG",
      siteName: platformName,
      url: siteConfig.url,
      title: "نظملي — مذاكرتك رحلة منظمة وفصلك كله تحت سيطرتك",
      description: siteConfig.description,
      images: [
        {
          url: "/brand/og-nazemly-logo-navy-20261231.jpg",
          width: 1197,
          height: 630,
          type: "image/jpeg",
          alt: "نظملي NAZEMLY OS",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "نظملي — مذاكرتك رحلة منظمة وفصلك كله تحت سيطرتك",
      description: siteConfig.description,
      images: ["/brand/og-nazemly-logo-navy-20261231.jpg"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1457E6" },
    { media: "(prefers-color-scheme: dark)", color: "#071A42" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { platformName } = await getPlatformSettings();
  return (
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${plexArabic.variable} ${rubik.variable}`}
    >
      <head>
        {/* سبلاش مرة واحدة بالجلسة: لو اتشافت، علّم قبل أول رسم عشان
            globals.css يخفيها فورًا — لا وميض ولا تكرار مع التنقل. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(sessionStorage.getItem('nz-splash-seen')==='1')document.documentElement.dataset.nzSplash='seen';}catch(e){}",
          }}
        />
        {/* التقاط حدث التثبيت من أول لحظة قبل ما أي زر يتركب، وتسجيل
            service worker عشان المتصفح يعرض التثبيت المباشر فعلًا. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__nazemlyInstallPrompt=e;window.dispatchEvent(new Event('nazemly:install-prompt'));});window.addEventListener('appinstalled',function(){window.__nazemlyInstallPrompt=null;window.dispatchEvent(new Event('nazemly:app-installed'));});if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(function(r){r.update();}).catch(function(){});}",
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try { var tc=document.cookie.split('; '); if (tc.includes('nazemly-theme=dark') || (!tc.some(function(c){return c.indexOf('nazemly-theme=')===0;}) && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark'); var a=JSON.parse(localStorage.getItem('nazemly-a11y')||'{}'); var r=document.documentElement; if(a.fontSize&&a.fontSize!=='normal')r.dataset.fontSize=a.fontSize; if(a.contrast==='high')r.dataset.contrast='high'; if(a.motion==='reduce')r.dataset.motion='reduce'; } catch {}",
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col text-ink">
        {/* رابط تخطي بلوحة المفاتيح: أول عنصر قابل للتركيز، بيظهر عند
            التركيز بس وينقل للمحتوى الرئيسي متجاوزًا الهيدر والتنقل. */}
        <a href="#main-content" className="nz-skip-link">
          تخطي للمحتوى الرئيسي
        </a>
        {/* لا بانر ترحيب إعلاني افتراضي: أول زيارة للزائر = SplashIntro بس. */}
        <SplashIntro />
        <CopyGuard />
        <ToastProvider><ChromeGate platformName={platformName}>{children}</ChromeGate></ToastProvider>
        <WhatsAppCta />
        <FloatingScrollGuard />
      </body>
    </html>
  );
}
