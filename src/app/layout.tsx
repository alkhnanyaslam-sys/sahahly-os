import type { Metadata, Viewport } from "next";
import { Cairo, Inter } from "next/font/google";
import "./globals.css";
import ChromeGate from "@/components/ChromeGate";
import { siteConfig } from "@/config/site";
import CopyGuard from "@/components/CopyGuard";
import ScreenShield from "@/components/student/ScreenShield";
import TelegramBanner from "@/components/TelegramBanner";
import WhatsAppCta from "@/components/WhatsAppCta";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-cairo",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} | نظام المدرس والسنتر والطالب`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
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
    siteName: siteConfig.name,
    url: siteConfig.url,
    title: `${siteConfig.name} | نظام المدرس والسنتر والطالب`,
    description: siteConfig.description,
    images: [
      {
        url: "/brand/og-image.png",
        width: 1200,
        height: 630,
        alt: `${siteConfig.name} · منصة المدرس والسنتر والطالب`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} | نظام المدرس والسنتر والطالب`,
    description: siteConfig.description,
    images: ["/brand/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0284C7",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${cairo.variable} ${inter.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try { if (document.cookie.split('; ').includes('nazemly-theme=dark')) document.documentElement.classList.add('dark'); } catch {}",
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col bg-surface-muted text-ink">
        <TelegramBanner />
        <CopyGuard />
        <ScreenShield />
        <ChromeGate>{children}</ChromeGate>
        <WhatsAppCta />
      </body>
    </html>
  );
}
