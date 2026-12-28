import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicMetadata } from "@/lib/seo";

/**
 * الصفحة نفسها مكوّن عميل فلا تقدر تصدّر metadata؛ الـ layout ده
 * بيحمل عنوانها ووصفها وبطاقة مشاركتها بدل وراثة الرئيسية.
 */
export const metadata: Metadata = publicMetadata({
  title: "إنشاء حساب مدرس",
  description: "أنشئ حسابك كمدرس أو سنتر على نظملي: مجموعات وحضور QR وتقييمات وتصحيح ذكي وتقارير واتساب.",
  path: "/signup",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
