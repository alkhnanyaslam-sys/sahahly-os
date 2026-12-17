export type SocialPlatform = "github" | "linkedin" | "facebook" | "whatsapp" | "telegram";

export interface SocialLink {
  platform: SocialPlatform;
  label: string;
  href: string;
}

export interface SiteConfig {
  name: string;
  nameAr: string;
  description: string;
  url: string;
  designer: {
    name: string;
    credit: string;
    copyright: string;
    socials: SocialLink[];
  };
  navLinks: { label: string; href: string }[];
}

/**
 * ملف الإعدادات المركزي للمنصة.
 * عدّل روابط التواصل الاجتماعي الخاصة بالمصمم من هنا فقط،
 * وستتحدث تلقائيًا في تذييل جميع الصفحات.
 */
export const siteConfig: SiteConfig = {
  name: "NAZEMLY OS",
  nameAr: "NAZEMLY OS",
  description:
    "منصة سحابية متكاملة للمدرسين والسناتر التعليمية في مصر: تصحيح ذكي للواجبات والامتحانات، حضور بالـ QR، متابعة الاشتراكات، وتقارير واتساب لأولياء الأمور.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  designer: {
    name: "Eslam Sherif",
    credit: "Designed by Eslam Sherif",
    copyright: "© 2026 NAZEMLY OS. All Rights Reserved to Eslam Sherif.",
    socials: [
      {
        platform: "github",
        label: "GitHub",
        href: "https://github.com",
      },
      {
        platform: "linkedin",
        label: "LinkedIn",
        href: "https://www.linkedin.com/in/eslam-sherif-5555b1449?utm_source=share_via&utm_content=profile&utm_medium=member_android",
      },
      {
        platform: "facebook",
        label: "Facebook",
        href: "https://www.facebook.com/share/1M8ejDiHtp/",
      },
      {
        platform: "whatsapp",
        label: "WhatsApp: 01016295024",
        href: "https://wa.me/201016295024",
      },
    ],
  },
  navLinks: [
    { label: "المميزات", href: "/#features" },
    { label: "قسم خاص للطلاب", href: "/#students" },
    { label: "كيف يعمل النظام", href: "/#how-it-works" },
    { label: "أسئلة شائعة", href: "/faq" },
    { label: "تسجيل الدخول", href: "/login" },
  ],
};
