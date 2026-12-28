import type { Metadata } from "next";
import type { ReactNode } from "react";
import { publicMetadata } from "@/lib/seo";

/**
 * الصفحة نفسها مكوّن عميل فلا تقدر تصدّر metadata؛ الـ layout ده
 * بيحمل عنوانها ووصفها وبطاقة مشاركتها بدل وراثة الرئيسية.
 */
export const metadata: Metadata = publicMetadata({
  title: "إنشاء حساب طالب",
  description: "أنشئ حسابك كطالب على نظملي: بنك أسئلة مصنف بمنهجك واختبارات ومراجعة أخطاء وخطة مذاكرة.",
  path: "/student/signup",
});

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
