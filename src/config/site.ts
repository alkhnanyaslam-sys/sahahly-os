export type SocialPlatform = "github" | "linkedin" | "facebook" | "whatsapp" | "telegram";

export interface SocialLink {
  platform: SocialPlatform;
  label: string;
  href: string;
}

/**
 * الرقم المعلن على الصفحة الرئيسية: «أكثر من كذا سؤال جاهز، وبيزيد كل يوم».
 *
 * قرار صاحب المشروع (٢١ ديسمبر ٢٠٢٦، ٢١:٠٢): الرقم ثابت ١٠٠٠٠، مش لايف من
 * البنك — عشان الصفحة ما تتحركش لو صف اتحجب أو اتشال.
 *
 * المقيس اللي الرقم واقف عليه: ١٠٧٨٢ صف في question_bank الساعة ٢١:٠٠ يوم
 * ٢١ ديسمبر ٢٠٢٦. يعني الرقم المعلن أقل من المقيس بـ٧٨٢ صف. لو البنك نزل تحت
 * ١٠٠٠٠، الرقم ده بقى غلط ولازم يتغيّر من هنا بقرار، مش يتصلّح لوحده.
 *
 * رقم على صفحة رئيسية وعد لناس مش عارفيننا، والوعد اللي بيكبر غلط أسوأ من وعد
 * صغير صح. القاعدة: الرقم المعلن يفضل تحت المقيس، والفرق يتكتب هنا.
 */
export const PUBLISHED_QUESTION_CLAIM = 10000;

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
    credit: "تصميم إسلام شريف",
    copyright: "© 2026 NAZEMLY OS. All Rights Reserved to Eslam Sherif.",
    socials: [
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
    { label: "الأسعار", href: "/#pricing" },
    { label: "للسنتر", href: "/#audiences" },
    { label: "للطالب", href: "/#students" },
    { label: "المسابقة", href: "/contest" },
    { label: "أسئلة شائعة", href: "/faq" },
    { label: "تسليم واجب", href: "/submit" },
    { label: "تسجيل الدخول", href: "/login" },
  ],
};
