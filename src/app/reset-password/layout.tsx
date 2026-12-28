import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicMetadata } from "@/lib/seo";

/**
 * الصفحة نفسها مكوّن عميل فلا تقدر تصدّر metadata؛ الـ layout ده
 * بيحمل عنوانها ووصفها وبطاقة مشاركتها بدل وراثة الرئيسية.
 */
export const metadata: Metadata = publicMetadata({
  title: "تعيين كلمة سر جديدة",
  description: "عيّن كلمة سر جديدة لحسابك على نظملي.",
  path: "/reset-password",
  index: false,
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
