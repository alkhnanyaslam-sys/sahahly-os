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
        allow: ["/", "/ministry", "/student/ministry-practice"],
        disallow: [
          "/student",
          "/teacher",
          "/owner",
          "/library",
          "/api/",
          "/dashboard",
          "/submit",
        ],
      },
    ],
  };
}
