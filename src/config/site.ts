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
    "منصة واحدة للمدرس والسنتر والطالب في مصر: تصحيح أوراق الطلاب سؤالًا بسؤال، حضور بالكود، اشتراك الشهر على شاشة واحدة، وحساب للطالب يراجع أخطاءه ويذاكر بكويزات.",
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
    { label: "بنك الأسئلة", href: "/#bank" },
    { label: "للمدرس والسنتر", href: "/#features" },
    { label: "الأسعار", href: "/#pricing" },
    { label: "للطالب", href: "/#students" },
    { label: "المسابقة", href: "/contest" },
    { label: "أسئلة شائعة", href: "/faq" },
    { label: "تسليم واجب", href: "/submit" },
    { label: "تسجيل الدخول", href: "/login" },
  ],
};
