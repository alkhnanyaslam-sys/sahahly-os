import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicMetadata } from "@/lib/seo";

/**
 * الصفحة نفسها مكوّن عميل فلا تقدر تصدّر metadata؛ الـ layout ده
 * بيحمل عنوانها ووصفها وبطاقة مشاركتها بدل وراثة الرئيسية.
 */
export const metadata: Metadata = publicMetadata({
  title: "دخول الطالب",
  description: "سجّل دخولك كطالب على نظملي وكمل مذاكرتك من مكان ما وقفت.",
  path: "/student/login",
  index: false,
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
