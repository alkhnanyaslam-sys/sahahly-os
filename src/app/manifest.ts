import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

/**
 * ملف التطبيق (PWA) بقيم مرجع الديمو v10
 * (assets/manifest.webmanifest): الاسم والألوان والأيقونات نفسها،
 * والأيقونات منسوخة حرفيًا من أصول المرجع إلى public/icon-*.png.
 * ملف manifest.webmanifest نفسه ما اتنسخش لـpublic لأن Next
 * بيولّد نفس المسار من هنا والتعارض بيكسر البناء؛ الوصف بس
 * حقيقي بدل «نسخة تجريبية للعرض».
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "نظملي — NAZEMLY OS",
    short_name: "نظملي",
    description: siteConfig.description,
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#0c1a36",
    theme_color: "#0c1a36",
    lang: "ar",
    dir: "rtl",
    scope: "/",
    categories: ["education"],
    icons: [
      { src: "/api/icon/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/api/icon/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/api/icon/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
