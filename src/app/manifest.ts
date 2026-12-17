import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

/**
 * ملف التطبيق (PWA): الاسم والأيقونات والألوان.
 * نفس العلامة اللي في التاب وفي النافبار، بمقاس ٥١٢ كمان.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${siteConfig.name} | نظام المدرس والسنتر والطالب`,
    short_name: "NAZEMLY OS",
    description: siteConfig.description,
    start_url: "/",
    display: "standalone",
    background_color: "#F5F8FC",
    theme_color: "#0284C7",
    lang: "ar",
    dir: "rtl",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
