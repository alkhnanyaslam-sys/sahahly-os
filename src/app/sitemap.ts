import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

/**
 * خريطة الموقع للصفحات العامة التسويقية بس.
 * لوحات الحساب والمكتبة وبنك الأسئلة بره (نفس قرار robots.ts).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteConfig.url.replace(/\/$/, "");
  const paths = [
    "/",
    "/pricing",
    "/faq",
    "/signup",
    "/student/signup",
    "/contest",
    "/contest/rules",
    "/contest/leaderboard",
    "/contest/privacy",
    "/privacy",
    "/terms",
  ];
  return paths.map((path) => ({
    url: `${base}${path}`,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.6,
  }));
}
