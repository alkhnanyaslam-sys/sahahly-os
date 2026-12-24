import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Rubik } from "next/font/google";
import "./globals.css";
import ChromeGate from "@/components/ChromeGate";
import { siteConfig } from "@/config/site";
import { getPlatformSettings } from "@/lib/platform-settings";
import CopyGuard from "@/components/CopyGuard";
import SplashIntro from "@/components/SplashIntro";
import WhatsAppCta from "@/components/WhatsAppCta";

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex-arabic",
});

const rubik = Rubik({
  subsets: ["latin"],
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
      default: `${platformName} | نظام المدرس والسنتر والطالب`,
      template: `%s | ${platformName}`,
    },
    description: siteConfig.description,
    applicationName: platformName,
    authors: [{ name: siteConfig.designer.name }],
    creator: siteConfig.designer.name,
    icons: {
      // مقاس 16 و32 مش نسخة مصغّرة من العلامة: الشكل المبسّط ده اللي بيقرأ في التاب.
      icon: [
        { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
        { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" },
        { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    openGraph: {
      type: "website",
      locale: "ar_EG",
      siteName: platformName,
      url: siteConfig.url,
      title: `${platformName} | نظام المدرس والسنتر والطالب`,
      description: siteConfig.description,
      images: [
        {
          url: "/brand/og-image.png",
          width: 1200,
          height: 630,
          alt: `${platformName} · منصة المدرس والسنتر والطالب`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${platformName} | نظام المدرس والسنتر والطالب`,
      description: siteConfig.description,
      images: ["/brand/og-image.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#2563EB" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1a36" },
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
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try { if (document.cookie.split('; ').includes('nazemly-theme=dark')) document.documentElement.classList.add('dark'); var a=JSON.parse(localStorage.getItem('nazemly-a11y')||'{}'); var r=document.documentElement; if(a.fontSize&&a.fontSize!=='normal')r.dataset.fontSize=a.fontSize; if(a.contrast==='high')r.dataset.contrast='high'; if(a.motion==='reduce')r.dataset.motion='reduce'; } catch {}",
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col text-ink">
        {/* لا بانر ترحيب إعلاني افتراضي: أول زيارة للزائر = SplashIntro بس. */}
        <SplashIntro />
        <CopyGuard />
        <ChromeGate platformName={platformName}>{children}</ChromeGate>
        <WhatsAppCta />
      </body>
    </html>
  );
}
