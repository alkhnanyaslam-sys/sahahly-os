import type { MetadataRoute } from "next";

/**
 * أوراق الوزارة مفتوحة للفهرسة، والكتب التجارية لأ.
 * المسارات المقفولة هنا هي اللي بتخدم نص الكتب أو بتعرضها: بنك المدرس،
 * الكويزات، المكتبة، وكل لوحات الحساب.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/library", "/student/ministry-practice"],
        disallow: [
          "/student",
          "/teacher",
          "/owner",
          "/api/",
          "/dashboard",
          "/submit",
        ],
      },
    ],
  };
}
