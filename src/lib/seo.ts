import type { Metadata } from "next";

/**
 * Metadata موحّدة للصفحات العامة الفرعية: عنوان ووصف خاصان بالصفحة،
 * canonical لمسارها هي (مش الرئيسية)، وOpen Graph/Twitter بنفس العنوان
 * والوصف وصورة المشاركة الرسمية. من غيرها كانت الصفحة الفرعية ترث
 * عنوان الرئيسية ووصفها ورابطها في المشاركة والفهرسة.
 * صفحات الدخول/الروابط الخاصة: index=false فتفضل بره الفهرسة مع
 * بقاء بطاقة مشاركة صحيحة لو اتبعتت لحد.
 */
export function publicMetadata(options: {
  title: string;
  description: string;
  /** مسار الصفحة نفسه للـ canonical وOG url؛ احذفه للروابط الخاصة (إحالة/توكن). */
  path?: string;
  index?: boolean;
  /** عنوان المشاركة لو بيختلف عن عنوان الصفحة (زي قالب المسابقة). */
  ogTitle?: string;
}): Metadata {
  const shareTitle = options.ogTitle ?? `${options.title} | نظملي`;
  return {
    title: options.title,
    description: options.description,
    ...(options.path ? { alternates: { canonical: options.path } } : {}),
    robots:
      options.index === false
        ? { index: false, follow: false }
        : { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "ar_EG",
      siteName: "نظملي",
      ...(options.path ? { url: options.path } : {}),
      title: shareTitle,
      description: options.description,
      images: [
        {
          url: "/api/og-image",
          width: 1200,
          height: 630,
          alt: "نظملي NAZEMLY OS",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description: options.description,
      images: ["/api/og-image"],
    },
  };
}
