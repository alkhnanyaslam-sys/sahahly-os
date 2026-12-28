import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_HREF } from "@/lib/wa-link";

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
  nameAr: "نظملي",
  description:
    "نظملي منصة واحدة للطالب والمدرس: بنك أسئلة موثق واختبارات ذكية ومراجعة أخطاء للطالب، وإدارة مجموعات وحضور وتقييمات وتقارير واتساب للمدرس — مذاكرتك رحلة منظمة وفصلك كله تحت سيطرتك.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  designer: {
    name: "Eslam Sherif",
    credit: "Developed by Eslam",
    copyright: "© 2026 NAZEMLY OS — جميع الحقوق محفوظة لنظملي",
    socials: [
      {
        platform: "telegram",
        label: "Telegram",
        href: "https://t.me/nazemlyos",
      },
      {
        platform: "linkedin",
        label: "LinkedIn",
        href: "https://www.linkedin.com/in/eslam-sherif-5555b1449?utm_source=share_via&utm_content=profile&utm_medium=member_android",
      },
      {
        platform: "facebook",
        label: "Facebook",
        href: "https://www.facebook.com/share/1ZMmhAo6dn/",
      },
      {
        platform: "whatsapp",
        label: `WhatsApp: ${SUPPORT_PHONE_DISPLAY}`,
        href: SUPPORT_WHATSAPP_HREF,
      },
    ],
  },
  navLinks: [
    { label: "الأسعار", href: "/pricing" },
    { label: "أسئلة شائعة", href: "/faq" },
    { label: "سياسة الخصوصية", href: "/privacy" },
    { label: "شروط الاستخدام", href: "/terms" },
    { label: "دخول الطالب", href: "/student/login" },
    { label: "دخول المدرس", href: "/login" },
  ],
};
